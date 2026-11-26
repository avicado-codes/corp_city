// Core domain types for Corp City. See docs/04-domain-model.md.
import type { ArtifactData } from "./artifactData.ts";

/** claude-code = headless `claude -p` on the server machine; api = the server calls a model API
 *  (Anthropic, Gemini, OpenAI, OpenRouter, Groq) with the CEO's key; mock = scripted demo agents. */
export type ProviderName = "claude-code" | "api" | "mock" | "replay";

/** Which model API a key belongs to (see vendors.ts). */
export type Vendor = "anthropic" | "gemini" | "openai" | "openrouter" | "groq";

/** What the session runs on. Never contains the key itself. */
export interface LlmInfo {
  vendor: Vendor;
  /** Cheap model for most roles; strong model for the Chief of Staff and the website (demo profile). */
  fast: string;
  strong: string;
}

export type RunPhase =
  | "pitching"
  | "designing"
  | "awaiting_approval"
  | "hiring"
  | "working"
  | "wrapping_up"
  | "done"
  | "failed";

export const RUN_PHASES: RunPhase[] = [
  "pitching",
  "designing",
  "awaiting_approval",
  "hiring",
  "working",
  "wrapping_up",
  "done",
];

export interface Run {
  id: string;
  companyName: string;
  pitch: string;
  phase: RunPhase;
  provider: ProviderName;
  budgetUsd: number;
  createdAt: string;
  /** Set on replay runs: the run being replayed. */
  replayOf?: string;
  /** Session owner (the logged-in user's handle). Auth is skipped for now. */
  owner?: string;
  /** Short session title, e.g. the business idea in a few words. */
  title?: string;
  /** Deliverable ids the CEO asked for (see DELIVERABLES). */
  deliverables?: string[];
  /** "api_key" = live agents billed to the CEO's key; "local" = headless Claude on the server
   *  machine's own login; "demo" = scripted agents, free. */
  billing?: "api_key" | "local" | "demo";
  /** For api runs: the vendor and models (never the key). */
  llm?: LlmInfo;
}

export interface Upload {
  id: string;
  /** Relative to the run workspace, e.g. "uploads/photo-1.jpg". */
  path: string;
  mime: string;
  originalName: string;
  /** Photos feed the website; documents are business context the agents can read. */
  kind?: "image" | "document";
  size?: number;
}

export type MemoryKind = "context" | "deliverable" | "decision" | "feedback" | "result" | "note";

/** One durable fact in the session's memory. Agents see recent entries in every prompt. */
export interface MemoryEntry {
  id: string;
  ts: string;
  /** "ceo", "system", or an agentId. */
  source: string;
  kind: MemoryKind;
  text: string;
}

/** A roughly once-a-minute digest of what an agent just did. The CEO can like it or ask for a redo. */
export interface AgentUpdate {
  id: string;
  agentId: string;
  ticketId: string | null;
  ts: string;
  /** Start of the window this update covers. */
  sinceTs: string;
  summary: string;
  steps: string[];
  artifactIds: string[];
  /** True for the update posted when a turn ends. */
  final: boolean;
  response?: { verdict: "liked" | "redo"; text?: string; ts: string };
}

export type DepartmentId =
  | "exec"
  | "people"
  | "finance"
  | "research"
  | "marketing"
  | "engineering"
  | "ops";

export interface Department {
  id: DepartmentId;
  name: string;
  color: string;
}

export type ModelAlias = "haiku" | "sonnet" | "opus";
export type Effort = "low" | "medium" | "high";

export type CompanyToolName =
  | "get_ticket"
  | "read_wiki"
  | "update_status"
  | "submit_artifact"
  | "ask_manager"
  | "create_ticket"
  | "review_artifact"
  | "propose_role"
  | "withdraw_role"
  | "finalize_org"
  | "assign_ticket"
  | "cancel_ticket"
  | "get_company_status"
  | "remember"
  | "recall"
  | "read_upload";

export interface RoleTemplate {
  id: string;
  title: string;
  department: DepartmentId;
  mandate: string;
  /** Built-in Claude Code tools visible to the model (for --tools). */
  builtinTools: string[];
  /** Patterns pre-approved for --allowedTools (narrower than builtinTools when needed). */
  allowedTools: string[];
  model: ModelAlias;
  effort: Effort;
  /** Agent-lifetime budget, API-equivalent USD. */
  budgetUsd: number;
  /** Per-turn cap passed to --max-budget-usd. */
  turnBudgetUsd: number;
  deliverables: string[];
  /** Leads review their department's work and may create tickets. */
  isLead?: boolean;
  /** Extra role-specific instructions appended to the system prompt. */
  instructions?: string;
}

export type AgentStatus =
  | "onboarding"
  | "idle"
  | "working"
  | "waiting"
  | "reviewing"
  | "messaging"
  | "error";

export interface Agent {
  id: string;
  roleId: string;
  name: string;
  title: string;
  department: DepartmentId;
  reportsTo: string | null;
  isLead: boolean;
  status: AgentStatus;
  currentTicketId: string | null;
  sessionId: string | null;
  spentUsd: number;
  budgetUsd: number;
  activity: string;
  model: ModelAlias;
  /** Custom role definition when the Orchestrator invents one. */
  customMandate?: string;
}

export type TicketStatus =
  | "todo"
  | "blocked"
  | "in_progress"
  | "in_review"
  | "changes_requested"
  | "done"
  | "cancelled";

export interface Ticket {
  id: string;
  /** Short human key like "T3". */
  key: string;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  ownerId: string;
  /** agentId, "ceo", or "auto". */
  reviewerId: string;
  createdBy: string;
  parentId: string | null;
  dependsOn: string[];
  status: TicketStatus;
  priority: "high" | "normal" | "low";
  artifactIds: string[];
  revision: number;
  /** Latest reviewer / CEO feedback, used for the revision turn. */
  feedback?: string;
  kind: "work" | "report";
  createdAt: string;
}

export type ArtifactKind = "markdown" | "csv" | "json" | "video" | "site" | "image";

export interface ArtifactReview {
  verdict: "pending" | "approved" | "changes_requested";
  by?: string;
  notes?: string;
}

export interface Artifact {
  id: string;
  ticketId: string;
  authorId: string;
  kind: ArtifactKind;
  title: string;
  /** Relative to the run workspace, e.g. "artifacts/promo.mp4" or "site/index.html". */
  path: string;
  summary: string;
  /** Equals ticket.revision + 1 at submission time. */
  version: number;
  review: ArtifactReview;
  createdAt: string;
  /** Structured numbers/items behind the file (see ArtifactData), so the UI can draw it without parsing. */
  data?: ArtifactData;
}

export type ChatKind = "chat" | "status_request" | "status_report" | "question" | "answer";

export interface ChatMessage {
  id: string;
  /** "orchestrator" for the main thread, otherwise the agentId of a DM thread. */
  threadId: string;
  from: string; // "ceo" | agentId
  to: string; // "ceo" | agentId
  text: string;
  kind: ChatKind;
  ts: string;
}

export interface LedgerEntry {
  id: string;
  agentId: string;
  department: DepartmentId;
  ticketId: string | null;
  costUsd: number;
  durationMs: number;
  model: string;
  ts: string;
}

export interface ProposedRole {
  roleId: string;
  title: string;
  department: DepartmentId;
  reason: string;
  /** roleId of the manager, or null = reports to the Chief of Staff. */
  reportsTo: string | null;
  custom?: { mandate: string };
}

export type TurnPurpose = "pitch" | "plan" | "ticket" | "review" | "message";

export const ORCHESTRATOR_ID = "agt_orchestrator";
