// Deterministic company rules: tickets, reviews, hiring, wrap-up, CEO messaging.
// Agents never change state directly; tools and the scheduler call into this module.
import fs from "node:fs";
import {
  DEPARTMENTS,
  ORCHESTRATOR_ID,
  ROLES_BY_ID,
  agentName,
  currentArtifacts,
  customRole,
  type Agent,
  type ChatKind,
  type ProposedRole,
  type RoleTemplate,
  type RunPhase,
  type Ticket,
  type TicketStatus,
} from "@corp/shared";
import { config, liveLimits } from "../config.ts";
import { newId, nowIso } from "../ids.ts";
import type { Job, RunHandle } from "../runHandle.ts";
import { remember } from "./memory.ts";
import { modelReview, quickProblems } from "./review.ts";
import { orchestratorNote } from "./updates.ts";

export class RuleError extends Error {}

// ───────────────────────────── helpers

export function roleOf(agent: Agent): RoleTemplate {
  return (
    ROLES_BY_ID[agent.roleId] ??
    customRole(agent.roleId, agent.title, agent.department, agent.customMandate ?? agent.title)
  );
}

export function setPhase(h: RunHandle, to: RunPhase) {
  const from = h.state.run?.phase;
  if (!from || from === to) return;
  h.emit("run.phase_changed", { from, to });
}

export function setTicketStatus(h: RunHandle, t: Ticket, to: TicketStatus, note?: string) {
  if (t.status === to) return;
  h.emit("ticket.status_changed", { ticketId: t.id, from: t.status, to, note });
}

export function say(
  h: RunHandle,
  from: string,
  to: string,
  text: string,
  kind: ChatKind = "chat",
  threadId?: string,
) {
  const thread =
    threadId ??
    (from === ORCHESTRATOR_ID || to === ORCHESTRATOR_ID
      ? "orchestrator"
      : from === "ceo"
        ? to
        : from);
  const message = { id: newId("msg"), threadId: thread, from, to, text, kind, ts: nowIso() };
  h.emit("chat.message", { message });
  return message;
}

const depsDone = (h: RunHandle, t: Ticket) =>
  t.dependsOn.every((d) => h.state.tickets[d]?.status === "done" || h.state.tickets[d]?.status === "cancelled");

// ───────────────────────────── run + org

export function hireOrchestrator(h: RunHandle) {
  const role = ROLES_BY_ID.orchestrator;
  const agent: Agent = {
    id: ORCHESTRATOR_ID,
    roleId: role.id,
    name: "Ava",
    title: role.title,
    department: "exec",
    reportsTo: null,
    isLead: true,
    status: "idle",
    currentTicketId: null,
    sessionId: null,
    spentUsd: 0,
    budgetUsd: role.budgetUsd,
    activity: "Waiting for your pitch",
    model: role.model,
  };
  h.emit("agent.hired", { agent });
}

export function proposeRole(h: RunHandle, p: ProposedRole) {
  const phase = h.state.run?.phase;
  if (!phase || !["pitching", "designing", "awaiting_approval"].includes(phase)) {
    throw new RuleError("The org can only change before the CEO approves it.");
  }
  if (p.roleId === "orchestrator") throw new RuleError("You (the Chief of Staff) are already on the team.");
  const existing = h.state.proposal.roles.some((r) => r.roleId === p.roleId);
  const cap = liveLimits(h.state.run!.provider).maxHires;
  if (!existing && h.state.proposal.roles.length >= cap) {
    throw new RuleError(`Team is capped at ${cap} hires for this run. Withdraw a role first, or finalize.`);
  }
  if (phase === "pitching") setPhase(h, "designing");
  h.emit("org.role_proposed", p);
}

export function finalizeOrg(h: RunHandle, companyName: string, charterMarkdown: string) {
  if (h.state.proposal.roles.length === 0) throw new RuleError("Propose at least one role first.");
  const charterPath = "wiki/company.md";
  fs.writeFileSync(h.resolveInWorkspace(charterPath), charterMarkdown);
  h.emit("org.proposal_ready", {
    companyName,
    charterPath,
    roles: h.state.proposal.roles.map((r) => r.roleId),
  });
  remember(h, ORCHESTRATOR_ID, "decision", `Company named “${companyName}”. Proposed team: ${h.state.proposal.roles.map((r) => r.title).join(", ")}.`);
  setPhase(h, "awaiting_approval");
}

export function approveOrg(h: RunHandle, removeRoles: string[] = [], addRoles: string[] = []) {
  if (h.state.run?.phase !== "awaiting_approval") throw new RuleError("There is no team proposal to approve yet.");
  const roles = h.state.proposal.roles.filter((r) => !removeRoles.includes(r.roleId));
  for (const id of addRoles) {
    const t = ROLES_BY_ID[id];
    if (t && id !== "orchestrator" && !roles.some((r) => r.roleId === id)) {
      roles.push({ roleId: id, title: t.title, department: t.department, reason: "Added by the CEO", reportsTo: null });
    }
  }
  h.emit("org.approved", { roles: roles.map((r) => r.roleId) });
  remember(
    h,
    "ceo",
    "decision",
    `CEO approved the team: ${roles.map((r) => r.title).join(", ")}.` +
      (removeRoles.length ? ` Removed: ${removeRoles.map((id) => ROLES_BY_ID[id]?.title ?? id).join(", ")}.` : "") +
      (addRoles.length ? ` Added by the CEO: ${addRoles.map((id) => ROLES_BY_ID[id]?.title ?? id).join(", ")}.` : ""),
  );
  setPhase(h, "hiring");

  // Leads first so reports can point at them.
  const ordered = [...roles].sort((a, b) => Number(!!ROLES_BY_ID[b.roleId]?.isLead) - Number(!!ROLES_BY_ID[a.roleId]?.isLead));
  const byRole = new Map<string, string>();
  ordered.forEach((p, i) => {
    const tmpl = ROLES_BY_ID[p.roleId] ?? customRole(p.roleId, p.title, p.department, p.custom?.mandate ?? p.title);
    const id = newId("agt");
    byRole.set(p.roleId, id);
    const deptLead = ordered.find(
      (o) => o.roleId !== p.roleId && ROLES_BY_ID[o.roleId]?.isLead && (ROLES_BY_ID[o.roleId]?.department ?? o.department) === tmpl.department,
    );
    const managerRole = p.reportsTo && p.reportsTo !== p.roleId ? p.reportsTo : deptLead?.roleId;
    const agent: Agent = {
      id,
      roleId: p.roleId,
      name: agentName(i),
      title: tmpl.title,
      department: tmpl.department,
      reportsTo: (managerRole && byRole.get(managerRole)) || ORCHESTRATOR_ID,
      isLead: !!tmpl.isLead,
      status: "onboarding",
      currentTicketId: null,
      sessionId: null,
      spentUsd: 0,
      budgetUsd: tmpl.budgetUsd,
      activity: "Settling in",
      model: tmpl.model,
      customMandate: p.custom?.mandate,
    };
    h.emit("agent.hired", { agent });
  });
  for (const id of byRole.values()) h.emit("agent.status_changed", { agentId: id, status: "idle", activity: "Ready" });
  h.enqueue({ kind: "plan", agentId: ORCHESTRATOR_ID });
}

// ───────────────────────────── tickets

export interface NewTicket {
  title: string;
  description: string;
  acceptanceCriteria: string[];
  ownerId: string;
  dependsOn?: string[];
  priority?: Ticket["priority"];
  parentId?: string | null;
  kind?: Ticket["kind"];
}

export function createTicket(h: RunHandle, createdBy: string, input: NewTicket): Ticket {
  const s = h.state;
  const owner = s.agents[input.ownerId] ?? Object.values(s.agents).find((a) => a.roleId === input.ownerId);
  if (!owner) {
    const team = Object.values(s.agents).map((a) => `${a.id} (${a.title})`).join(", ");
    throw new RuleError(`Unknown owner "${input.ownerId}". Team: ${team}`);
  }
  if (input.kind !== "report" && owner.id === ORCHESTRATOR_ID) {
    throw new RuleError("Assign work to your team; the Chief of Staff only writes the final launch report.");
  }
  const creator = s.agents[createdBy];
  if (creator && creator.id !== ORCHESTRATOR_ID && owner.department !== creator.department) {
    throw new RuleError("Leads can only assign tickets inside their own department.");
  }
  const workCount = s.ticketOrder.filter((id) => s.tickets[id].kind === "work").length;
  if (input.kind !== "report" && workCount >= config.maxTickets) {
    throw new RuleError(`Ticket limit (${config.maxTickets}) reached.`);
  }
  const dependsOn = (input.dependsOn ?? []).map((ref) => {
    const t = s.tickets[ref] ?? Object.values(s.tickets).find((x) => x.key === ref);
    if (!t) throw new RuleError(`Unknown dependency "${ref}". Create dependencies first and use their ids.`);
    return t.id;
  });

  const reviewMode = liveLimits(s.run!.provider).reviewMode;
  let reviewerId = owner.reportsTo ?? "ceo";
  if (input.kind === "report") reviewerId = "auto";
  else if (reviewMode === "auto") reviewerId = "auto";
  else if (reviewMode === "mixed" && reviewerId === ORCHESTRATOR_ID) reviewerId = "auto";

  const ticket: Ticket = {
    id: newId("tkt"),
    key: `T${s.ticketOrder.length + 1}`,
    title: input.title,
    description: input.description,
    acceptanceCriteria: input.acceptanceCriteria,
    ownerId: owner.id,
    reviewerId,
    createdBy,
    parentId: input.parentId ?? null,
    dependsOn,
    status: "todo",
    priority: input.priority ?? "normal",
    artifactIds: [],
    revision: 0,
    kind: input.kind ?? "work",
    createdAt: nowIso(),
  };
  if (!depsDone(h, ticket)) ticket.status = "blocked";
  h.emit("ticket.created", { ticket });
  return h.state.tickets[ticket.id];
}

/** Keep blocked/todo in sync with dependencies. Emits only on change. */
export function refreshBlocked(h: RunHandle) {
  for (const id of h.state.ticketOrder) {
    const t = h.state.tickets[id];
    if (t.status === "blocked" && depsDone(h, t) && !h.stuck.has(t.id)) setTicketStatus(h, t, "todo", "Dependencies done");
    else if (t.status === "todo" && !depsDone(h, t)) setTicketStatus(h, t, "blocked", "Waiting on dependencies");
  }
}

/** Next ticket this agent can start, or null. */
export function nextTicketFor(h: RunHandle, agentId: string): Ticket | null {
  const phase = h.state.run?.phase;
  if (phase !== "working" && phase !== "wrapping_up") return null;
  const rank = { high: 0, normal: 1, low: 2 } as const;
  const ready = h.state.ticketOrder
    .map((id) => h.state.tickets[id])
    .filter((t) => t.ownerId === agentId && (t.status === "todo" || t.status === "changes_requested") && depsDone(h, t))
    .sort((a, b) => rank[a.priority] - rank[b.priority] || a.createdAt.localeCompare(b.createdAt));
  return ready[0] ?? null;
}

// ───────────────────────────── reviews

export function startReview(h: RunHandle, ticketId: string) {
  const t = h.state.tickets[ticketId];
  if (!t || t.status !== "in_review") return;
  const reviewer = h.state.agents[t.reviewerId];
  if (t.reviewerId === "ceo") return; // waits for the CEO in the UI
  if (!reviewer || t.reviewerId === "auto") {
    const problem = quickProblems(h, ticketId);
    if (problem) return applyReview(h, ticketId, "changes_requested", "auto", problem);
    // One model check per ticket, on the first version only: revisions are approved once they pass
    // the file checks, so a picky judge can't loop and burn the budget.
    if (t.kind === "work" && t.revision === 0) {
      void modelReview(h, ticketId).then((j) => {
        const now = h.state.tickets[ticketId];
        if (!now || now.status !== "in_review") return;
        try {
          if (j?.verdict === "changes_requested") applyReview(h, ticketId, "changes_requested", "auto", j.notes || "Please revise.");
          else applyReview(h, ticketId, "approved", "auto", j?.notes || "Checks passed");
        } catch (err) {
          if (!(err instanceof RuleError)) console.error("[review]", err);
        }
      });
      return;
    }
    return applyReview(h, ticketId, "approved", "auto", "Checks passed");
  }
  h.enqueue({ kind: "review", agentId: reviewer.id, ticketId });
}

export function applyReview(
  h: RunHandle,
  ticketId: string,
  verdict: "approved" | "changes_requested",
  by: string,
  notes?: string,
) {
  const t = h.state.tickets[ticketId];
  if (!t) throw new RuleError("Unknown ticket.");
  const allowed: TicketStatus[] = by === "ceo" ? ["in_review", "done"] : ["in_review"];
  if (!allowed.includes(t.status)) {
    throw new RuleError(`Ticket ${t.key} is ${t.status.replace("_", " ")}, so it can't be reviewed now.`);
  }
  for (const a of currentArtifacts(h.state, ticketId)) {
    h.emit("artifact.reviewed", { artifactId: a.id, verdict, by, notes });
  }
  if (by === "ceo") {
    // A CEO verdict supersedes any pending agent review of this ticket.
    for (const [agentId, q] of h.queues) {
      h.queues.set(agentId, q.filter((j) => !(j.kind === "review" && j.ticketId === ticketId)));
    }
  }
  if (verdict === "changes_requested") {
    const who = by === "ceo" ? "CEO" : by === "auto" ? "Quality check" : h.state.agents[by]?.name ?? by;
    if (by === "ceo") remember(h, "ceo", "feedback", `${t.key} “${t.title}”: ${notes ?? "Please revise."}`);
    setTicketStatus(h, t, "changes_requested", `${who}: ${notes ?? "Please revise."}`);
    return;
  }
  setTicketStatus(h, t, "done", notes);
  if (t.kind === "work") {
    const sums = currentArtifacts(h.state, ticketId).map((a) => `${a.title}: ${a.summary}`).join("; ");
    remember(h, t.ownerId, "result", `${t.key} “${t.title}” approved${by === "ceo" ? " by the CEO" : ""}. ${sums}`);
  }
  onTicketDone(h, t, by);
}

function onTicketDone(h: RunHandle, t: Ticket, by: string) {
  if (t.kind === "report") {
    const art = currentArtifacts(h.state, t.id)[0];
    if (art) h.emit("report.published", { artifactId: art.id });
    setPhase(h, "done");
    const s = h.state;
    const work = s.ticketOrder.map((id) => s.tickets[id]).filter((x) => x.kind === "work" && x.status === "done");
    const revisions = work.reduce((n, x) => n + x.revision, 0);
    const cost = s.ledger.totalUsd;
    say(
      h,
      ORCHESTRATOR_ID,
      "ceo",
      `All done. The team delivered ${work.length} pieces of work (${work.map((x) => x.title).join(", ")})` +
        (revisions ? ` after ${revisions} revision${revisions > 1 ? "s" : ""}` : "") +
        `. Total cost $${cost.toFixed(3)}. Your launch report is ready, with next steps at the end.`,
      "status_report",
      "orchestrator",
    );
    remember(h, ORCHESTRATOR_ID, "result", `Launch complete: ${work.length} deliverables approved, $${cost.toFixed(3)} spent. Launch report published.`);
    return;
  }
  const owner = h.state.agents[t.ownerId];
  const unlocked = h.state.ticketOrder
    .map((id) => h.state.tickets[id])
    .filter((d) => d.dependsOn.includes(t.id) && d.dependsOn.every((x) => x === t.id || h.state.tickets[x]?.status === "done"));
  const who = by === "ceo" ? "you" : by === "auto" ? "the quality check" : h.state.agents[by]?.name ?? by;
  orchestratorNote(
    h,
    `${owner?.name ?? "The team"} finished ${t.key} “${t.title}”, approved by ${who}.` +
      (unlocked.length ? ` That unblocks ${unlocked.map((d) => d.key).join(", ")}.` : ""),
    t.id,
  );
  // Downstream invalidation: a revised upstream ticket re-opens finished dependents.
  if (t.revision > 0) {
    for (const id of h.state.ticketOrder) {
      const d = h.state.tickets[id];
      if (d.status === "done" && d.dependsOn.includes(t.id) && d.kind === "work") {
        setTicketStatus(h, d, "changes_requested", `Upstream ${t.key} "${t.title}" was revised. Update your work to match it.`);
      }
    }
  }
}

/** Called by the scheduler when a ticket turn ends. */
export function onTicketTurnEnded(h: RunHandle, job: Extract<Job, { kind: "ticket" }>, ok: boolean, error?: string) {
  const t = h.state.tickets[job.ticketId];
  if (!t || t.status !== "in_progress") return;
  if (currentArtifacts(h.state, t.id).length > 0) {
    setTicketStatus(h, t, "in_review");
    const redo = h.pendingRedo.get(t.id);
    if (redo) {
      // The CEO asked for changes mid-turn: send this version straight back with their notes.
      h.pendingRedo.delete(t.id);
      applyReview(h, t.id, "changes_requested", "ceo", redo);
      return;
    }
    startReview(h, t.id);
    return;
  }
  const n = h.nudges.get(t.id) ?? 0;
  if (n < 1) {
    h.nudges.set(t.id, n + 1);
    h.enqueue({ kind: "ticket", agentId: job.agentId, ticketId: t.id, nudge: true }, true);
    return;
  }
  const why = ok ? "No artifact was submitted." : `Agent failed: ${error ?? "unknown error"}`;
  h.emit("system.error", { message: `${t.key} is stuck. ${why}`, agentId: job.agentId, ticketId: t.id });
  h.stuck.add(t.id);
  setTicketStatus(h, t, "blocked", why);
}

export function onReviewTurnEnded(h: RunHandle, job: Extract<Job, { kind: "review" }>) {
  const t = h.state.tickets[job.ticketId];
  if (t?.status === "in_review") applyReview(h, t.id, "approved", job.agentId, "Approved (no explicit verdict given)");
}

/** When all work is done, give the Chief of Staff the launch-report ticket. */
export function checkWrapUp(h: RunHandle) {
  const s = h.state;
  if (s.run?.phase !== "working") return;
  const work = s.ticketOrder.map((id) => s.tickets[id]).filter((t) => t.kind === "work" && t.status !== "cancelled");
  if (work.length === 0 || work.some((t) => t.status !== "done")) return;
  if (s.ticketOrder.some((id) => s.tickets[id].kind === "report")) return;
  setPhase(h, "wrapping_up");
  createTicket(h, ORCHESTRATOR_ID, {
    kind: "report",
    title: "Final review + launch report",
    description:
      "Review everything the team produced and write launch-report.md for the CEO: what was produced (with file paths), key numbers (prices, margin), cost by department, open risks, and 3 suggested next tickets.",
    acceptanceCriteria: ["Covers every artifact", "Includes prices and margin", "Lists next steps"],
    ownerId: ORCHESTRATOR_ID,
    dependsOn: work.map((t) => t.id),
    priority: "high",
  });
}

// ───────────────────────────── CEO messaging

export const PRE_WORK: RunPhase[] = ["pitching", "designing", "awaiting_approval"];

export function ceoChat(h: RunHandle, to: string, text: string) {
  const target = to === "orchestrator" ? ORCHESTRATOR_ID : to;
  const agent = h.state.agents[target];
  if (!agent) throw new RuleError("Unknown agent.");
  const msg = say(h, "ceo", target, text, "chat", target === ORCHESTRATOR_ID ? "orchestrator" : target);
  if (target === ORCHESTRATOR_ID && PRE_WORK.includes(h.state.run!.phase)) {
    // One queued pitch turn covers every CEO message that arrives before it starts.
    const queued = (h.queues.get(target) ?? []).some((j) => j.kind === "pitch");
    if (!queued) h.enqueue({ kind: "pitch", agentId: target });
    return msg;
  }
  h.enqueue({ kind: "message", agentId: target, messageId: msg.id });
  h.pausedAgents.delete(target);
  if (h.running.has(target)) {
    say(h, target, "ceo", "Got it. I'll reply as soon as I finish my current step.", "status_report");
  }
  return msg;
}

/**
 * The CEO reacted to a live update. "liked" is recorded in memory. "redo" sends the work back:
 * finished work is reopened with the notes, work in progress is redone as soon as it's submitted,
 * and anything else becomes a direct message.
 */
export function respondToUpdate(h: RunHandle, updateId: string, verdict: "liked" | "redo", text?: string) {
  const u = h.state.updates.find((x) => x.id === updateId);
  if (!u) throw new RuleError("Unknown update.");
  const agent = h.state.agents[u.agentId];
  if (!agent) throw new RuleError("Unknown agent.");
  const notes = text?.trim();
  if (verdict === "redo" && !notes) throw new RuleError("Say what should change.");
  h.emit("update.responded", { updateId, verdict, text: notes });
  const t = u.ticketId ? h.state.tickets[u.ticketId] : undefined;
  if (verdict === "liked") {
    remember(h, "ceo", "feedback", `CEO liked ${agent.name}'s update${t ? ` on ${t.key} “${t.title}”` : ""}: “${u.summary.slice(0, 160)}”${notes ? ` Note: ${notes}` : ""}`);
    if (notes) say(h, "ceo", agent.id, notes, "chat", agent.id === ORCHESTRATOR_ID ? "orchestrator" : agent.id);
    return;
  }
  const quoted = `About your update “${u.summary.slice(0, 120)}”: ${notes}`;
  if (agent.id === ORCHESTRATOR_ID || !t || t.kind === "report") {
    remember(h, "ceo", "feedback", `To ${agent.name}: ${notes}`);
    ceoChat(h, agent.id === ORCHESTRATOR_ID ? "orchestrator" : agent.id, quoted);
    return;
  }
  say(h, "ceo", agent.id, quoted, "chat", agent.id);
  if (t.status === "in_review" || t.status === "done") {
    applyReview(h, t.id, "changes_requested", "ceo", notes);
    say(h, agent.id, "ceo", `On it. I'll redo ${t.key} with that change.`, "status_report", agent.id);
  } else if (t.status === "in_progress") {
    h.pendingRedo.set(t.id, notes!);
    remember(h, "ceo", "feedback", `${t.key} “${t.title}”: ${notes}`);
    say(h, agent.id, "ceo", `Noted. I'll finish this pass and then redo ${t.key} with your change.`, "status_report", agent.id);
  } else {
    // Not started or already being revised: the note reaches the agent through company memory.
    remember(h, "ceo", "feedback", `${t.key} “${t.title}”: ${notes}`);
    say(h, agent.id, "ceo", `Noted for ${t.key}. I'll work it in.`, "status_report", agent.id);
  }
}

/** Instant, runtime-generated status card. No LLM call. */
export function requestStatus(h: RunHandle, agentId: string) {
  const a = h.state.agents[agentId];
  if (!a) throw new RuleError("Unknown agent.");
  say(h, "ceo", agentId, "Status update?", "status_request");
  const run = h.running.get(agentId);
  const t = a.currentTicketId ? h.state.tickets[a.currentTicketId] : null;
  const mine = h.state.ticketOrder.map((id) => h.state.tickets[id]).filter((x) => x.ownerId === agentId);
  const done = mine.filter((x) => x.status === "done").length;
  const parts: string[] = [];
  if (run && t) {
    const secs = Math.round((Date.now() - run.startedAt) / 1000);
    parts.push(`Working on ${t.key} “${t.title}” for ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}.`);
  } else if (run) {
    parts.push(`Busy (${run.job.kind}).`);
  } else {
    parts.push("Idle right now.");
  }
  if (a.activity) parts.push(`Last step: ${a.activity}.`);
  parts.push(`${done}/${mine.length} of my tickets done. Spent $${a.spentUsd.toFixed(3)} of $${a.budgetUsd.toFixed(2)}.`);
  say(h, agentId, "ceo", parts.join(" "), "status_report");
}

export function departmentCap(h: RunHandle, dept: Agent["department"]) {
  return Object.values(h.state.agents)
    .filter((a) => a.department === dept)
    .reduce((sum, a) => sum + a.budgetUsd, 0);
}

export const deptName = (d: Agent["department"]) => DEPARTMENTS[d]?.name ?? d;
