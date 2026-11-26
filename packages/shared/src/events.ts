// Event catalog. See docs/06-api-and-events.md.
import type {
  Agent,
  AgentUpdate,
  MemoryEntry,
  AgentStatus,
  Artifact,
  ArtifactReview,
  ChatMessage,
  DepartmentId,
  LedgerEntry,
  ProposedRole,
  Run,
  RunPhase,
  Ticket,
  TicketStatus,
  TurnPurpose,
  Upload,
} from "./domain.ts";

export interface EventMap {
  "run.created": { run: Run };
  "run.phase_changed": { from: RunPhase; to: RunPhase };
  "upload.added": { upload: Upload };
  "chat.message": { message: ChatMessage };
  "org.role_proposed": ProposedRole;
  "org.role_withdrawn": { roleId: string; reason: string };
  "org.proposal_ready": { companyName: string; charterPath: string; roles: string[] };
  "org.approved": { roles: string[] };
  "agent.hired": { agent: Agent };
  "agent.status_changed": { agentId: string; status: AgentStatus; activity?: string };
  "agent.turn_started": {
    agentId: string;
    ticketId: string | null;
    purpose: TurnPurpose;
    model: string;
  };
  "agent.thought": { agentId: string; text: string };
  "agent.tool_started": { agentId: string; toolUseId: string; tool: string; label: string };
  "agent.tool_completed": { agentId: string; toolUseId: string; ok: boolean };
  "agent.turn_completed": {
    agentId: string;
    ok: boolean;
    costUsd: number;
    durationMs: number;
    numTurns: number;
    sessionId: string | null;
    error?: string;
  };
  "ticket.created": { ticket: Ticket };
  "ticket.assigned": { ticketId: string; ownerId: string };
  "ticket.status_changed": {
    ticketId: string;
    from: TicketStatus;
    to: TicketStatus;
    note?: string;
  };
  "artifact.submitted": { artifact: Artifact };
  "artifact.reviewed": {
    artifactId: string;
    verdict: Exclude<ArtifactReview["verdict"], "pending">;
    by: string;
    notes?: string;
  };
  "ledger.entry": { entry: LedgerEntry };
  "budget.warning": BudgetPayload;
  "budget.exceeded": BudgetPayload;
  "usage.rate_limit": { window: string; status: string; resetsAt: number };
  "report.published": { artifactId: string };
  "system.error": { message: string; agentId?: string; ticketId?: string };
  "memory.added": { entry: MemoryEntry };
  "agent.update": { update: AgentUpdate };
  "update.responded": { updateId: string; verdict: "liked" | "redo"; text?: string };
}

export interface BudgetPayload {
  scope: "agent" | "department" | "run";
  id: string;
  spentUsd: number;
  capUsd: number;
  department?: DepartmentId;
}

export type EventType = keyof EventMap;

export interface CorpEvent<T extends EventType = EventType> {
  id: string;
  runId: string;
  seq: number;
  ts: string;
  type: T;
  payload: EventMap[T];
}

/** Discriminated union of every concrete event, handy for switch statements. */
export type AnyEvent = { [K in EventType]: CorpEvent<K> }[EventType];
