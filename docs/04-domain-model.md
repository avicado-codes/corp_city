# 04 · Domain model

All state is built by folding events in order (see [06-api-and-events.md](06-api-and-events.md)). The types below live in `packages/shared/src/domain.ts`.

## Entities

```ts
type RunPhase =
  | "pitching"            // CEO ↔ Orchestrator chat, clarifying questions
  | "designing"           // Orchestrator producing the org design
  | "awaiting_approval"   // org proposed, CEO reviewing
  | "hiring"              // agents being created, HR onboarding
  | "working"             // tickets being executed
  | "wrapping_up"         // final review + launch report
  | "done" | "failed";

interface Run {
  id: string;                     // run_xxxx
  companyName: string;            // e.g. "Wick & Wonder"
  pitch: string;
  uploads: Upload[];              // CEO photos and documents
  phase: RunPhase;
  provider: "claude-code" | "api" | "mock" | "replay";
  billing?: "api_key" | "local" | "demo";
  llm?: { vendor: "anthropic" | "gemini" | "openai" | "openrouter"; fast: string; strong: string };
  budgetUsd: number;              // run-level hard cap
  createdAt: string;
  owner?: string;                 // login handle; scopes GET /api/runs
  title?: string;                 // the CEO's short name for the business
  deliverables?: string[];        // DELIVERABLES ids ticked on New session
  billing?: "api_key" | "demo";   // whose money: the CEO's key, or free demo agents
  // The API key itself is never part of Run or any event.
}

interface Upload { id: string; path: string; mime: string; caption?: string;
                   kind?: "image" | "document"; size?: number }

interface MemoryEntry {           // memory.added
  id: string;                     // mem_xxxx
  ts: string;
  source: string;                 // "ceo" | agentId | "system"
  kind: "context" | "deliverable" | "decision" | "feedback" | "result" | "note";
  text: string;
}

interface AgentUpdate {           // agent.update, about once a minute per working agent
  id: string;                     // upd_xxxx
  agentId: string;
  ticketId: string | null;
  ts: string;
  sinceTs: string;                // start of the window it covers
  summary: string;                // one line, past tense
  steps: string[];                // tool-call labels in the window
  artifactIds: string[];          // submitted in the window
  final: boolean;                 // true = end of a turn
  response?: { verdict: "liked" | "redo"; text?: string; ts: string };
}

interface Department {
  id: "exec" | "people" | "finance" | "research" | "marketing" | "engineering" | "ops";
  name: string;                   // "Marketing"
  color: string;                  // token used for room + avatars
  budgetUsd: number;
}

interface RoleTemplate {          // from the role catalog (05-agent-runtime.md)
  id: string;                     // "copywriter"
  title: string;                  // "Copywriter"
  department: Department["id"];
  mandate: string;                // what this role is responsible for
  builtinTools: string[];         // for --tools / --allowedTools
  companyTools: CompanyTool[];
  model: "haiku" | "sonnet" | "opus";
  effort: "low" | "medium" | "high";
  defaultBudgetUsd: number;
  deliverables: string[];         // "copy.md", "captions.json"
}

type AgentStatus =
  | "onboarding"   // just hired
  | "idle"         // no ticket
  | "working"      // in a turn on a ticket
  | "waiting"      // blocked on a dependency or a manager's answer
  | "reviewing"    // reviewing someone else's artifact
  | "messaging"    // answering a CEO DM or status request
  | "error";

interface Agent {
  id: string;                     // agt_xxxx
  roleId: string;
  name: string;                   // "Maya (Copywriter)"
  title: string;
  department: Department["id"];
  reportsTo: string | null;       // agentId; Orchestrator's is null (reports to CEO)
  isLead: boolean;
  status: AgentStatus;
  currentTicketId: string | null;
  sessionId: string | null;       // Claude Code session, for --resume
  spentUsd: number;
  budgetUsd: number;
  activity: string;               // short live line: "Rendering promo.mp4…"
}

type TicketStatus =
  | "todo" | "blocked" | "in_progress" | "in_review"
  | "changes_requested" | "done" | "cancelled";

interface Ticket {
  id: string;                     // tkt_xxxx
  title: string;                  // "Write tagline, description and 3 captions"
  description: string;
  acceptanceCriteria: string[];
  ownerId: string;                // agentId
  reviewerId: string;             // usually the owner's reportsTo
  createdBy: string;              // agentId or "ceo"
  parentId: string | null;        // for delegated sub-tickets
  dependsOn: string[];            // ticketIds that must be done first
  status: TicketStatus;
  priority: "high" | "normal" | "low";
  artifactIds: string[];
  revision: number;               // 0, then +1 per changes_requested
}

type ArtifactKind = "markdown" | "csv" | "json" | "video" | "site" | "image";

interface Artifact {
  id: string;                     // art_xxxx
  ticketId: string;
  authorId: string;
  kind: ArtifactKind;
  title: string;
  path: string;                   // relative to workspace, e.g. "artifacts/promo.mp4"
  summary: string;                // one-line description from the author
  version: number;
  review: { verdict: "pending" | "approved" | "changes_requested"; by?: string; notes?: string };
}

interface ChatMessage {
  id: string;                     // msg_xxxx
  threadId: string;               // "orchestrator" or an agentId (CEO DMs)
  from: "ceo" | string;           // agentId
  to: "ceo" | string;
  text: string;
  kind: "chat" | "status_request" | "status_report" | "question" | "answer";
  ts: string;
}

interface LedgerEntry {
  id: string;
  agentId: string;
  department: Department["id"];
  ticketId: string | null;
  costUsd: number;                // total_cost_usd from the turn's result message
  durationMs: number;
  model: string;
  ts: string;
}
```

## Ticket state machine

```mermaid
stateDiagram-v2
  [*] --> todo
  todo --> blocked: has unfinished dependsOn
  blocked --> todo: all dependencies done
  todo --> in_progress: scheduler starts owner's turn
  in_progress --> in_review: submit_artifact
  in_progress --> blocked: ask_manager (waiting for answer)
  in_review --> done: reviewer approves
  in_review --> changes_requested: reviewer / CEO requests changes
  changes_requested --> in_progress: revision turn (--resume), revision+1
  done --> changes_requested: CEO rejects later (downstream re-opened)
  todo --> cancelled
  in_progress --> cancelled: CEO / Orchestrator cancels
  done --> [*]
```

Rules the runtime enforces:
- Only the runtime moves tickets between states. Agents ask through tools.
- `in_progress → in_review` needs at least one artifact from this revision.
- A ticket whose dependencies aren't all `done` is `blocked`.
- **Downstream invalidation:** if a `done` ticket goes back to `changes_requested` (for example, the CEO rejects the tagline), every `done` ticket that depends on it gets a "refresh" note. Those tickets are re-run *after* the revision is approved, so the video and landing page pick up the new tagline.

## Agent state machine

```mermaid
stateDiagram-v2
  [*] --> onboarding: agent.hired
  onboarding --> idle
  idle --> working: turn on ticket
  idle --> messaging: CEO DM / status request
  idle --> reviewing: review assigned
  working --> waiting: ask_manager / dependency
  waiting --> working: answer arrives
  working --> idle: turn completed
  messaging --> idle
  reviewing --> idle
  working --> error: process failed
  error --> idle: retry
```

An agent has **at most one turn running at a time**. CEO DMs to a busy agent are queued and delivered as the next turn.

## Budget and ledger

- Every `agent.turn_completed` adds a `LedgerEntry`.
- Before starting a turn, the runtime checks run spend, department spend and agent spend against their caps. If a turn would exceed a cap, the ticket is `blocked` and a `budget.exceeded` event goes to the CFO desk and the CEO.
- At 80% of any cap, a `budget.warning` event fires and shows as a toast.
- Costs come from Claude Code's `total_cost_usd`. On key sessions that's what the CEO's key was billed; demo agents report scripted figures, and the UI labels those "simulated".

## Candle-demo ticket graph

```mermaid
flowchart LR
  T1[T1 Market Analyst<br/>competitor + price scan<br/>research.md] --> T4
  T2[T2 HR<br/>onboarding packets<br/>wiki/team.md]
  T3[T3 Copywriter<br/>name check, tagline, description, 3 captions<br/>copy.md · captions.json] --> T5 & T6
  T4[T4 CFO<br/>pricing + unit economics<br/>pricing.csv · pricing.md] --> T6
  T5[T5 Video Producer<br/>15s promo from 3 photos + captions<br/>promo.mp4] -.file contract.-> T6
  T6[T6 Web Developer<br/>landing page<br/>site/index.html] --> T7
  T3 -->|review| ML((Marketing Lead))
  T5 -->|review| ML
  T7[T7 Orchestrator<br/>final review + launch report<br/>launch-report.md]
  T1 --> T7
  T2 --> T7
  T5 --> T7
```

The web page doesn't wait for the video. It embeds `artifacts/promo.mp4` by an agreed file path (the "file contract"), so the page and video are built in parallel and the page shows the video as soon as it exists. This keeps the critical path short (see [08-demo-script.md](08-demo-script.md)).
