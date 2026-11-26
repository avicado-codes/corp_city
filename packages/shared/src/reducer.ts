// Pure event fold used by both the server (authoritative) and the web store.
import type {
  Agent,
  AgentUpdate,
  MemoryEntry,
  Artifact,
  ChatMessage,
  DepartmentId,
  LedgerEntry,
  ProposedRole,
  Run,
  Ticket,
  Upload,
} from "./domain.ts";
import type { AnyEvent } from "./events.ts";

export type TranscriptItem =
  | { kind: "thought"; ts: string; text: string }
  | { kind: "tool"; ts: string; toolUseId: string; tool: string; label: string; ok: boolean | null }
  | { kind: "turn"; ts: string; purpose: string; ticketId: string | null; costUsd?: number; ok?: boolean; durationMs?: number };

export interface RunState {
  run: Run | null;
  uploads: Upload[];
  agents: Record<string, Agent>;
  agentOrder: string[];
  tickets: Record<string, Ticket>;
  ticketOrder: string[];
  artifacts: Record<string, Artifact>;
  artifactOrder: string[];
  messages: ChatMessage[];
  proposal: { roles: ProposedRole[]; ready: boolean; companyName: string | null; charterPath: string | null };
  ledger: {
    totalUsd: number;
    byAgent: Record<string, number>;
    byDepartment: Partial<Record<DepartmentId, number>>;
    entries: LedgerEntry[];
  };
  transcripts: Record<string, TranscriptItem[]>;
  rateLimit: { window: string; status: string; resetsAt: number } | null;
  reportArtifactId: string | null;
  errors: { ts: string; message: string; agentId?: string; ticketId?: string }[];
  memory: MemoryEntry[];
  updates: AgentUpdate[];
  lastSeq: number;
}

export const TRANSCRIPT_CAP = 300;
export const UPDATES_CAP = 600;

export function emptyState(): RunState {
  return {
    run: null,
    uploads: [],
    agents: {},
    agentOrder: [],
    tickets: {},
    ticketOrder: [],
    artifacts: {},
    artifactOrder: [],
    messages: [],
    proposal: { roles: [], ready: false, companyName: null, charterPath: null },
    ledger: { totalUsd: 0, byAgent: {}, byDepartment: {}, entries: [] },
    transcripts: {},
    rateLimit: null,
    reportArtifactId: null,
    errors: [],
    memory: [],
    updates: [],
    lastSeq: 0,
  };
}

function pushTranscript(s: RunState, agentId: string, item: TranscriptItem) {
  const list = (s.transcripts[agentId] ??= []);
  list.push(item);
  if (list.length > TRANSCRIPT_CAP) list.splice(0, list.length - TRANSCRIPT_CAP);
}

/**
 * Applies one event to the state, mutating it in place and returning it.
 * (The web store wraps this with immutable updates via structuredClone/immer-like copy.)
 */
export function applyEvent(s: RunState, e: AnyEvent): RunState {
  s.lastSeq = Math.max(s.lastSeq, e.seq);
  switch (e.type) {
    case "run.created":
      s.run = { ...e.payload.run };
      break;
    case "run.phase_changed":
      if (s.run) s.run.phase = e.payload.to;
      break;
    case "upload.added":
      s.uploads.push(e.payload.upload);
      break;
    case "chat.message":
      s.messages.push(e.payload.message);
      break;
    case "org.role_proposed": {
      const i = s.proposal.roles.findIndex((r) => r.roleId === e.payload.roleId);
      if (i >= 0) s.proposal.roles[i] = e.payload;
      else s.proposal.roles.push(e.payload);
      break;
    }
    case "org.role_withdrawn":
      s.proposal.roles = s.proposal.roles.filter((r) => r.roleId !== e.payload.roleId);
      break;
    case "org.proposal_ready":
      s.proposal.ready = true;
      s.proposal.companyName = e.payload.companyName;
      s.proposal.charterPath = e.payload.charterPath;
      if (s.run) s.run.companyName = e.payload.companyName;
      break;
    case "org.approved":
      s.proposal.roles = s.proposal.roles.filter((r) => e.payload.roles.includes(r.roleId));
      break;
    case "agent.hired":
      if (!s.agents[e.payload.agent.id]) s.agentOrder.push(e.payload.agent.id);
      s.agents[e.payload.agent.id] = { ...e.payload.agent };
      break;
    case "agent.status_changed": {
      const a = s.agents[e.payload.agentId];
      if (a) {
        a.status = e.payload.status;
        if (e.payload.activity !== undefined) a.activity = e.payload.activity;
        if (e.payload.status === "idle") a.currentTicketId = null;
      }
      break;
    }
    case "agent.turn_started": {
      const a = s.agents[e.payload.agentId];
      if (a) a.currentTicketId = e.payload.ticketId;
      pushTranscript(s, e.payload.agentId, {
        kind: "turn",
        ts: e.ts,
        purpose: e.payload.purpose,
        ticketId: e.payload.ticketId,
      });
      break;
    }
    case "agent.thought": {
      const list = (s.transcripts[e.payload.agentId] ??= []);
      const last = list[list.length - 1];
      if (last && last.kind === "thought") last.text += e.payload.text;
      else pushTranscript(s, e.payload.agentId, { kind: "thought", ts: e.ts, text: e.payload.text });
      break;
    }
    case "agent.tool_started": {
      const a = s.agents[e.payload.agentId];
      if (a) a.activity = e.payload.label;
      pushTranscript(s, e.payload.agentId, {
        kind: "tool",
        ts: e.ts,
        toolUseId: e.payload.toolUseId,
        tool: e.payload.tool,
        label: e.payload.label,
        ok: null,
      });
      break;
    }
    case "agent.tool_completed": {
      const list = s.transcripts[e.payload.agentId] ?? [];
      for (let i = list.length - 1; i >= 0; i--) {
        const it = list[i];
        if (it.kind === "tool" && it.toolUseId === e.payload.toolUseId) {
          it.ok = e.payload.ok;
          break;
        }
      }
      break;
    }
    case "agent.turn_completed": {
      const a = s.agents[e.payload.agentId];
      if (a && e.payload.sessionId) a.sessionId = e.payload.sessionId;
      const list = s.transcripts[e.payload.agentId] ?? [];
      for (let i = list.length - 1; i >= 0; i--) {
        const it = list[i];
        if (it.kind === "turn") {
          it.costUsd = e.payload.costUsd;
          it.ok = e.payload.ok;
          it.durationMs = e.payload.durationMs;
          break;
        }
      }
      break;
    }
    case "ticket.created":
      if (!s.tickets[e.payload.ticket.id]) s.ticketOrder.push(e.payload.ticket.id);
      s.tickets[e.payload.ticket.id] = { ...e.payload.ticket, artifactIds: [...e.payload.ticket.artifactIds] };
      break;
    case "ticket.assigned": {
      const t = s.tickets[e.payload.ticketId];
      if (t) t.ownerId = e.payload.ownerId;
      break;
    }
    case "ticket.status_changed": {
      const t = s.tickets[e.payload.ticketId];
      if (t) {
        if (e.payload.to === "changes_requested") {
          t.revision += 1;
          if (e.payload.note) t.feedback = e.payload.note;
        }
        t.status = e.payload.to;
      }
      break;
    }
    case "artifact.submitted": {
      const art = e.payload.artifact;
      if (!s.artifacts[art.id]) s.artifactOrder.push(art.id);
      s.artifacts[art.id] = { ...art, review: { ...art.review } };
      const t = s.tickets[art.ticketId];
      if (t && !t.artifactIds.includes(art.id)) t.artifactIds.push(art.id);
      break;
    }
    case "artifact.reviewed": {
      const art = s.artifacts[e.payload.artifactId];
      if (art) art.review = { verdict: e.payload.verdict, by: e.payload.by, notes: e.payload.notes };
      break;
    }
    case "ledger.entry": {
      const en = e.payload.entry;
      s.ledger.totalUsd += en.costUsd;
      s.ledger.byAgent[en.agentId] = (s.ledger.byAgent[en.agentId] ?? 0) + en.costUsd;
      s.ledger.byDepartment[en.department] = (s.ledger.byDepartment[en.department] ?? 0) + en.costUsd;
      s.ledger.entries.push(en);
      const a = s.agents[en.agentId];
      if (a) a.spentUsd += en.costUsd;
      break;
    }
    case "usage.rate_limit":
      s.rateLimit = { ...e.payload };
      break;
    case "report.published":
      s.reportArtifactId = e.payload.artifactId;
      break;
    case "system.error":
      s.errors.push({ ts: e.ts, ...e.payload });
      break;
    case "memory.added":
      s.memory.push(e.payload.entry);
      break;
    case "agent.update":
      s.updates.push({ ...e.payload.update, steps: [...e.payload.update.steps], artifactIds: [...e.payload.update.artifactIds] });
      if (s.updates.length > UPDATES_CAP) s.updates.splice(0, s.updates.length - UPDATES_CAP);
      break;
    case "update.responded": {
      const u = s.updates.find((x) => x.id === e.payload.updateId);
      if (u) u.response = { verdict: e.payload.verdict, text: e.payload.text, ts: e.ts };
      break;
    }
    case "budget.warning":
    case "budget.exceeded":
      break;
  }
  return s;
}

/** Artifacts of a ticket's current revision. */
export function currentArtifacts(s: RunState, ticketId: string): Artifact[] {
  const t = s.tickets[ticketId];
  if (!t) return [];
  return t.artifactIds.map((id) => s.artifacts[id]).filter((a) => a && a.version === t.revision + 1);
}
