// Single dispatcher for CEO commands, shared by the WebSocket hub and POST /api/runs/:id/command.
import { DELIVERABLES_BY_ID, ORCHESTRATOR_ID, detectKey, type ChatMessage, type Command, type LlmInfo, type ProviderName } from "@corp/shared";
import { config } from "./config.ts";
import { newId, nowIso } from "./ids.ts";
import type { RunHandle } from "./runHandle.ts";
import { store } from "./store.ts";
import { attach, interrupt, scheduleTick } from "./runtime/scheduler.ts";
import { PRE_WORK, RuleError, applyReview, approveOrg, ceoChat, hireOrchestrator, requestStatus, respondToUpdate } from "./runtime/workflow.ts";
import { remember } from "./runtime/memory.ts";

export interface CreateRunOptions {
  pitch?: string;
  title?: string;
  owner?: string;
  deliverables?: string[];
  apiKey?: string;
  /** From the key check: vendor and models for api runs. */
  llm?: LlmInfo;
  provider?: Exclude<ProviderName, "replay">;
  /** false = wait for uploads, then POST /api/runs/:id/start. */
  start?: boolean;
}

/**
 * A session = one business idea. The key picks the engine: "claude -p" runs headless Claude Code
 * on this machine (its own login); an API key from any supported vendor makes the server call that
 * vendor's API directly, billed to the key; no key = the free scripted demo agents.
 */
export function createRun(opts: CreateRunOptions = {}): RunHandle {
  const h = store.create(newId("run"));
  const raw = opts.apiKey?.trim() || undefined;
  const kind = raw ? detectKey(raw) : null;
  const provider = opts.provider ?? (kind?.engine === "local" ? "claude-code" : kind?.engine === "api" && opts.llm ? "api" : "mock");
  const billing = provider === "mock" ? "demo" : kind?.engine === "api" ? "api_key" : "local";
  // Only real keys are held (in memory). An Anthropic key on a claude-code run still bills that key.
  h.apiKey = kind?.engine === "api" ? raw : undefined;
  attach(h);
  const deliverables = (opts.deliverables ?? []).filter((d) => DELIVERABLES_BY_ID[d]);
  h.emit("run.created", {
    run: {
      id: h.id,
      companyName: "",
      pitch: opts.pitch?.trim() ?? "",
      phase: "pitching",
      provider,
      budgetUsd: config.runBudgetUsd,
      createdAt: nowIso(),
      owner: opts.owner,
      title: opts.title?.trim() || titleFrom(opts.pitch ?? ""),
      deliverables,
      billing,
      ...(provider === "api" && opts.llm ? { llm: opts.llm } : {}),
    },
  });
  hireOrchestrator(h);
  if (opts.pitch?.trim()) remember(h, "ceo", "context", opts.pitch.trim());
  if (deliverables.length) remember(h, "ceo", "deliverable", `The CEO wants: ${deliverables.map((d) => DELIVERABLES_BY_ID[d].label).join(", ")}.`);
  if (opts.start !== false) startRun(h);
  return h;
}

/** Hand the pitch to the Chief of Staff. Called once the CEO's files are uploaded. */
export function startRun(h: RunHandle) {
  if (h.isReplay) throw new RuleError("This is a replay; it's read-only.");
  if (h.state.messages.some((m) => m.from === "ceo" && m.threadId === "orchestrator")) return;
  const pitch = h.state.run?.pitch?.trim();
  if (!pitch) throw new RuleError("Describe the business first.");
  const files = h.state.uploads.length ? ` I've attached ${h.state.uploads.length} file${h.state.uploads.length > 1 ? "s" : ""}.` : "";
  ceoChat(h, "orchestrator", pitch + files);
}

function titleFrom(pitch: string) {
  const first = pitch.split(/[.!?\n]/)[0].trim();
  return first.length > 48 ? first.slice(0, 46).replace(/\s+\S*$/, "") + "…" : first || "New business";
}

/** Throws RuleError with a user-facing message when a command isn't allowed. */
export function dispatch(cmd: Exclude<Command, { type: "subscribe" | "unsubscribe" }>): void {
  const h = store.get(cmd.runId);
  if (!h) throw new RuleError("Unknown run.");
  if (h.isReplay) throw new RuleError("This is a replay; it's read-only.");
  switch (cmd.type) {
    case "chat.send":
      ceoChat(h, cmd.to, cmd.text);
      break;
    case "agent.request_status":
      requestStatus(h, cmd.agentId);
      break;
    case "agent.interrupt":
      if (!h.state.agents[cmd.agentId]) throw new RuleError("Unknown agent.");
      interrupt(h, cmd.agentId);
      break;
    case "org.approve":
      approveOrg(h, cmd.removeRoles, cmd.addRoles);
      break;
    case "org.skip_questions":
      h.skipQuestions = true;
      ceoChat(h, ORCHESTRATOR_ID, "Skip the questions and build the team with your best judgment.");
      break;
    case "artifact.review": {
      const art = h.state.artifacts[cmd.artifactId];
      if (!art) throw new RuleError("Unknown artifact.");
      applyReview(h, art.ticketId, cmd.verdict, "ceo", cmd.notes);
      break;
    }
    case "memory.add":
      remember(h, "ceo", "context", cmd.text);
      break;
    case "update.respond":
      respondToUpdate(h, cmd.updateId, cmd.verdict, cmd.text);
      break;
    case "run.pause":
      h.paused = true;
      break;
    case "run.resume":
      h.paused = false;
      scheduleTick(h);
      break;
  }
}

/** After a restart, turns that were running are gone: put their work back in the queue. */
export function repairAfterRestart(h: RunHandle) {
  for (const id of h.state.ticketOrder) {
    const t = h.state.tickets[id];
    if (t.status === "in_progress") h.emit("ticket.status_changed", { ticketId: t.id, from: t.status, to: "todo", note: "Server restarted" });
    if (t.status === "in_review" && t.reviewerId !== "ceo") h.enqueue({ kind: "review", agentId: t.reviewerId === "auto" ? ORCHESTRATOR_ID : t.reviewerId, ticketId: t.id });
  }
  for (const id of h.state.agentOrder) {
    const a = h.state.agents[id];
    if (a.status !== "idle") h.emit("agent.status_changed", { agentId: a.id, status: "idle", activity: "Back at my desk" });
  }
  const phase = h.state.run?.phase;
  if (phase === "hiring" && h.state.ticketOrder.length === 0) h.enqueue({ kind: "plan", agentId: ORCHESTRATOR_ID });
  // Queued chat turns lived in memory: re-queue every CEO message that never got a reply.
  const waiting = new Map<string, ChatMessage>();
  for (const m of h.state.messages) {
    if (m.from === "ceo" && h.state.agents[m.to]) waiting.set(m.to, m);
    else if (m.to === "ceo" && m.kind !== "status_report") waiting.delete(m.from);
  }
  for (const [agentId, m] of waiting) {
    if (agentId === ORCHESTRATOR_ID && phase && PRE_WORK.includes(phase)) h.enqueue({ kind: "pitch", agentId });
    else h.enqueue({ kind: "message", agentId, messageId: m.id });
  }
  attach(h);
}
