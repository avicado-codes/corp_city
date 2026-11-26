// Picks what runs next and drives single agent turns. See docs/05-agent-runtime.md §5.
import fs from "node:fs";
import path from "node:path";
import { ORCHESTRATOR_ID, toolLabel, type Agent, type ModelAlias, type RoleTemplate } from "@corp/shared";
import { config, liveLimits, publicBaseUrl } from "../config.ts";
import { newId, newToken, nowIso } from "../ids.ts";
import { purposeOf, type Job, type RunHandle } from "../runHandle.ts";
import { store } from "../store.ts";
import type { AgentEvent, AgentProvider, TurnInput } from "../providers/types.ts";
import { claudeCodeProvider } from "../providers/claudeCode.ts";
import { mockProvider } from "../providers/mock.ts";
import { apiProvider } from "../providers/api.ts";
import { buildPrompt, systemParts } from "./prompts.ts";
import { callTool } from "./tools.ts";
import { noteStep, postUpdate, startUpdateClock } from "./updates.ts";
import {
  checkWrapUp,
  departmentCap,
  nextTicketFor,
  onReviewTurnEnded,
  onTicketTurnEnded,
  refreshBlocked,
  roleOf,
  say,
  setPhase,
  setTicketStatus,
} from "./workflow.ts";

const providers: Record<string, AgentProvider> = { "claude-code": claudeCodeProvider, api: apiProvider, mock: mockProvider };

const pendingTick = new Set<string>();

/** Debounced: many events in one burst produce one scheduling pass. */
export function scheduleTick(h: RunHandle) {
  if (pendingTick.has(h.id)) return;
  pendingTick.add(h.id);
  setImmediate(() => {
    pendingTick.delete(h.id);
    try {
      tick(h);
    } catch (err) {
      console.error("[scheduler] tick failed", err);
    }
  });
}

/** Wire a run into the scheduler (call once per run). */
export function attach(h: RunHandle) {
  h.on(() => scheduleTick(h));
  startUpdateClock(h);
  scheduleTick(h);
}

function tick(h: RunHandle) {
  if (h.isReplay || h.paused || !h.state.run || h.needsKey) return;
  if (h.state.run.phase === "done" || h.state.run.phase === "failed") return;
  refreshBlocked(h);
  // Groq's free tier allows only a few thousand tokens per minute per model: two turns at a time
  // keeps a session moving instead of stacking up 429s.
  const maxConcurrent = Math.min(liveLimits(h.state.run.provider).maxConcurrent, h.state.run.llm?.vendor === "groq" ? 2 : Infinity);
  const order = [ORCHESTRATOR_ID, ...h.state.agentOrder.filter((id) => id !== ORCHESTRATOR_ID)];
  for (const agentId of order) {
    if (h.running.has(agentId)) continue;
    const agent = h.state.agents[agentId];
    if (!agent) continue;
    const q = h.queues.get(agentId) ?? [];
    let job: Job | undefined = q[0];
    // CEO-facing turns (pitch chat, DMs) skip the concurrency limit so the CEO never waits on the queue.
    const interactive = job?.kind === "pitch" || job?.kind === "message";
    if (!interactive && h.running.size >= maxConcurrent) continue;
    if (job) q.shift();
    else if (h.pausedAgents.has(agentId)) continue;
    else {
      const t = nextTicketFor(h, agentId);
      if (t) job = { kind: "ticket", agentId, ticketId: t.id };
    }
    if (!job) continue;
    if (!budgetAllows(h, agent)) {
      if (job.kind !== "ticket") q.unshift(job);
      continue;
    }
    startTurn(h, job);
  }
  checkWrapUp(h);
}

function budgetAllows(h: RunHandle, agent: Agent): boolean {
  const run = h.state.run!;
  const total = h.state.ledger.totalUsd;
  const over = (scope: "run" | "agent", id: string, spent: number, cap: number) => {
    const key = `${scope}:${id}:exceeded`;
    if (!h.budgetFlags.has(key)) {
      h.budgetFlags.add(key);
      h.emit("budget.exceeded", { scope, id, spentUsd: spent, capUsd: cap });
    }
    return false;
  };
  if (total >= run.budgetUsd) return over("run", run.id, total, run.budgetUsd);
  if (agent.spentUsd >= agent.budgetUsd) return over("agent", agent.id, agent.spentUsd, agent.budgetUsd);
  return true;
}

function checkBudgetWarnings(h: RunHandle, agent: Agent) {
  const warn = (scope: "run" | "agent" | "department", id: string, spent: number, cap: number) => {
    const key = `${scope}:${id}:warn`;
    if (cap > 0 && spent >= cap * 0.8 && !h.budgetFlags.has(key)) {
      h.budgetFlags.add(key);
      h.emit("budget.warning", { scope, id, spentUsd: spent, capUsd: cap, department: scope === "department" ? agent.department : undefined });
    }
  };
  const s = h.state;
  warn("run", s.run!.id, s.ledger.totalUsd, s.run!.budgetUsd);
  warn("agent", agent.id, agent.spentUsd, agent.budgetUsd);
  warn("department", agent.department, s.ledger.byDepartment[agent.department] ?? 0, departmentCap(h, agent.department));
}

/** "sonnet" = the session's strong model, "haiku" = its fast one (on api runs these map to the
 *  vendor's models, e.g. Gemini Pro / Flash). */
function modelFor(h: RunHandle, role: RoleTemplate): ModelAlias {
  const strongRoles = liveLimits(h.state.run!.provider).strongRoles;
  if (strongRoles === null) return role.model; // mock: whatever the catalog says
  return strongRoles.includes(role.id) ? "sonnet" : "haiku";
}

function resumeFor(h: RunHandle, agent: Agent, job: Job): string | null {
  if (!agent.sessionId) return null;
  switch (job.kind) {
    case "pitch":
    case "plan":
    case "message":
      return agent.sessionId;
    case "ticket":
      return job.nudge || (h.state.tickets[job.ticketId]?.revision ?? 0) > 0 ? agent.sessionId : null;
    case "review":
      return null; // review prompts are self-contained; a fresh session is cheaper
  }
}

function writeMcpConfig(h: RunHandle, agentId: string): string {
  let token = h.tokens.get(agentId);
  if (!token) {
    token = newToken();
    h.tokens.set(agentId, token);
    store.registerToken(token, h.id, agentId);
  }
  const file = path.join(h.dir, "mcp", `${agentId}.json`);
  fs.writeFileSync(
    file,
    JSON.stringify({ mcpServers: { company: { type: "http", url: `${publicBaseUrl()}/mcp`, headers: { Authorization: `Bearer ${token}` } } } }, null, 2),
  );
  return file;
}

const STATUS_BY_PURPOSE = { pitch: "messaging", plan: "working", ticket: "working", review: "reviewing", message: "messaging" } as const;

function activityFor(h: RunHandle, job: Job): string {
  switch (job.kind) {
    case "pitch":
      return "Listening to your pitch";
    case "plan":
      return "Planning the work";
    case "ticket":
      return `Starting ${h.state.tickets[job.ticketId]?.key ?? "a ticket"}`;
    case "review":
      return `Reviewing ${h.state.tickets[job.ticketId]?.key ?? "work"}`;
    case "message":
      return "Reading your message";
  }
}

function startTurn(h: RunHandle, job: Job) {
  const agent = h.state.agents[job.agentId];
  const role = roleOf(agent);
  const provider = providers[h.state.run!.provider] ?? mockProvider;

  if (job.kind === "pitch") h.pitchRounds += 1;
  if (job.kind === "ticket") {
    const t = h.state.tickets[job.ticketId];
    if (t.status === "todo" || t.status === "changes_requested") setTicketStatus(h, t, "in_progress");
  }
  const model = modelFor(h, role);
  const ticketId = job.kind === "ticket" || job.kind === "review" ? job.ticketId : null;
  h.emit("agent.status_changed", { agentId: agent.id, status: STATUS_BY_PURPOSE[job.kind], activity: activityFor(h, job) });
  h.emit("agent.turn_started", { agentId: agent.id, ticketId, purpose: purposeOf(job), model });
  // agent.turn_started sets currentTicketId, which get_ticket and the prompts rely on.
  const live = h.state.agents[agent.id];

  const abort = new AbortController();
  h.running.set(agent.id, { job, abort, startedAt: Date.now() });
  h.turnArtifacts.set(agent.id, new Set());

  const cwd = h.agentDir(agent.id);
  // Uploaded documents are business context: every agent may Read them.
  const hasUploads = h.state.uploads.length > 0;
  const withRead = (list: string[]) => (hasUploads && !list.includes("Read") ? [...list, "Read"] : list);
  const input: TurnInput = {
    run: h,
    agent: live,
    role: { ...role, model, builtinTools: withRead(role.builtinTools), allowedTools: withRead(role.allowedTools) },
    job,
    prompt: buildPrompt(h, live, role, job),
    systemPrompt: "",
    systemParts: systemParts(h, live, role),
    cwd,
    addDirs: hasUploads ? [path.join(h.workspace, "uploads")] : [],
    mcpConfigPath: provider.name === "claude-code" ? writeMcpConfig(h, agent.id) : "",
    resumeSessionId: resumeFor(h, live, job),
    turnBudgetUsd: Math.max(0.05, Math.min(role.turnBudgetUsd, live.budgetUsd - live.spentUsd)),
    callTool: (name, args) => callTool(h, agent.id, name, args),
  };
  input.systemPrompt = `${input.systemParts.shared}\n\n${input.systemParts.own}`;
  void runTurn(h, provider, input, abort);
}

async function runTurn(h: RunHandle, provider: AgentProvider, input: TurnInput, abort: AbortController) {
  const { agent, job } = input;
  const started = Date.now();
  const timeoutMs = job.kind === "ticket" ? config.turnTimeoutMs : Math.min(config.turnTimeoutMs, 150_000);
  const timer = setTimeout(() => abort.abort(new Error("timeout")), timeoutMs);

  // Streamed model text ("thoughts") is not persisted or broadcast: nothing in the app shows it,
  // and it used to be most of the event log. The turn's final reply is kept (chat or update).

  let outcome: Extract<AgentEvent, { kind: "turn_completed" }> | null = null;
  let sessionId: string | null = input.resumeSessionId;
  let lastRate = "";
  try {
    for await (const ev of provider.startTurn(input, abort.signal)) {
      switch (ev.kind) {
        case "session":
          sessionId = ev.sessionId;
          break;
        case "thought":
          break;
        case "tool_started": {
          const label = toolLabel(ev.tool, ev.input).label;
          h.emit("agent.tool_started", { agentId: agent.id, toolUseId: ev.toolUseId, tool: ev.tool, label });
          if (job.kind !== "pitch") noteStep(h, agent.id, label);
          break;
        }
        case "tool_completed":
          h.emit("agent.tool_completed", { agentId: agent.id, toolUseId: ev.toolUseId, ok: ev.ok });
          break;
        case "rate_limit": {
          const key = `${ev.window}:${ev.status}:${ev.resetsAt}`;
          if (key !== lastRate) {
            lastRate = key;
            h.emit("usage.rate_limit", { window: ev.window, status: ev.status, resetsAt: ev.resetsAt });
          }
          break;
        }
        case "turn_completed":
          outcome = ev;
          if (ev.sessionId) sessionId = ev.sessionId;
          break;
      }
    }
  } catch (err) {
    const reason = abort.signal.aborted ? String((abort.signal.reason as Error)?.message ?? "stopped") : (err as Error).message;
    outcome = { kind: "turn_completed", ok: false, result: "", costUsd: 0, durationMs: Date.now() - started, numTurns: 0, sessionId, error: reason };
  } finally {
    clearTimeout(timer);
  }
  if (!outcome) {
    const reason = abort.signal.aborted ? String((abort.signal.reason as Error)?.message ?? "stopped") : "no result";
    outcome = { kind: "turn_completed", ok: false, result: "", costUsd: 0, durationMs: Date.now() - started, numTurns: 0, sessionId, error: reason };
  }

  h.running.delete(agent.id);
  h.emit("agent.turn_completed", {
    agentId: agent.id,
    ok: outcome.ok,
    costUsd: outcome.costUsd,
    durationMs: outcome.durationMs,
    numTurns: outcome.numTurns,
    sessionId,
    error: outcome.error,
  });
  if (outcome.costUsd > 0) {
    const ticketId = job.kind === "ticket" || job.kind === "review" ? job.ticketId : null;
    h.emit("ledger.entry", {
      entry: { id: newId("led"), agentId: agent.id, department: agent.department, ticketId, costUsd: outcome.costUsd, durationMs: outcome.durationMs, model: outcome.model ?? input.role.model, ts: nowIso() },
    });
    checkBudgetWarnings(h, h.state.agents[agent.id]);
  }
  if (!outcome.ok && outcome.error) {
    h.emit("system.error", { message: `${agent.name} (${agent.title}): ${outcome.error}`, agentId: agent.id });
  }
  h.emit("agent.status_changed", { agentId: agent.id, status: outcome.ok || outcome.error === "stopped" ? "idle" : "error", activity: outcome.ok ? "Done" : "Hit a problem" });
  if (!outcome.ok) setTimeout(() => {
    if (h.state.agents[agent.id]?.status === "error") h.emit("agent.status_changed", { agentId: agent.id, status: "idle", activity: "Ready" });
  }, 4000);

  afterTurn(h, job, outcome);
}

function afterTurn(h: RunHandle, job: Job, outcome: Extract<AgentEvent, { kind: "turn_completed" }>) {
  const reply = outcome.result?.trim();
  // Close the agent's update window with what the turn produced.
  if (job.kind === "ticket" || job.kind === "plan" || job.kind === "review") {
    const fallback = !outcome.ok ? `Hit a problem: ${outcome.error ?? "unknown error"}.` : undefined;
    const ticketId = job.kind === "ticket" || job.kind === "review" ? job.ticketId : null;
    postUpdate(h, job.agentId, { final: true, summary: reply || fallback, ticketId });
  } else h.digest.delete(job.agentId);
  switch (job.kind) {
    case "pitch": {
      if (reply) say(h, ORCHESTRATOR_ID, "ceo", reply, "chat", "orchestrator");
      else if (!outcome.ok) say(h, ORCHESTRATOR_ID, "ceo", "Sorry, I hit a snag there. Could you say that again?", "chat", "orchestrator");
      // Safety net: roles proposed, no question asked, but no finalize_org → one forced finalize turn.
      const asked = /\?\s*$/.test(reply ?? "") || /\?["”']?\s*$/m.test(reply ?? "");
      const pending = h.state.run!.phase === "designing" && h.state.proposal.roles.length > 0;
      if (outcome.ok && pending && !asked && !h.forcedFinalize) {
        h.forcedFinalize = true;
        h.skipQuestions = true;
        h.enqueue({ kind: "pitch", agentId: ORCHESTRATOR_ID });
        return scheduleTick(h);
      }
      break;
    }
    case "plan": {
      const tickets = h.state.ticketOrder.filter((id) => h.state.tickets[id].kind === "work");
      if (reply) say(h, ORCHESTRATOR_ID, "ceo", reply, "chat", "orchestrator");
      if (tickets.length > 0) setPhase(h, "working");
      else {
        h.emit("system.error", { message: "The Chief of Staff didn't create any tickets. Retrying the plan.", agentId: ORCHESTRATOR_ID });
        if ((h.nudges.get("plan") ?? 0) < 1) {
          h.nudges.set("plan", 1);
          h.enqueue({ kind: "plan", agentId: ORCHESTRATOR_ID });
        }
      }
      break;
    }
    case "ticket":
      if (outcome.error === "stopped") {
        const t = h.state.tickets[job.ticketId];
        if (t?.status === "in_progress") setTicketStatus(h, t, "todo", "Stopped by the CEO");
      } else onTicketTurnEnded(h, job, outcome.ok, outcome.error);
      break;
    case "review":
      onReviewTurnEnded(h, job);
      break;
    case "message": {
      const m = h.state.messages.find((x) => x.id === job.messageId);
      if (reply && m) say(h, job.agentId, m.from, reply, m.kind === "question" ? "answer" : "chat", m.from === "ceo" ? undefined : m.threadId);
      break;
    }
  }
  if (job.kind === "pitch" && !(h.queues.get(ORCHESTRATOR_ID) ?? []).some((j) => j.kind === "pitch")) h.skipQuestions = false;
  scheduleTick(h);
}

/** CEO pressed Stop on an agent: kill the turn and pause the agent until the CEO messages it. */
export function interrupt(h: RunHandle, agentId: string): boolean {
  const r = h.running.get(agentId);
  h.pausedAgents.add(agentId);
  if (!r) return false;
  r.abort.abort(new Error("stopped"));
  return true;
}
