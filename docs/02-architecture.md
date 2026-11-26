# 02 · Architecture

## System overview

```mermaid
flowchart LR
  subgraph Browser["Browser (apps/web)"]
    UI[Landing · Sessions · New session · Team · 3D Floor + live updates · Agent pages · Deliverables · Memory]
    Store[(Zustand store<br/>folded from events)]
    UI <--> Store
  end

  subgraph Server["Server (apps/server, :8787)"]
    API[REST API]
    WS[WebSocket hub]
    ORCH[Orchestrator runtime<br/>scheduler · tickets · reviews]
    BUS[Event bus]
    LOG[(runs/&lt;id&gt;/events.jsonl)]
    MCP[Company tools<br/>MCP server /mcp]
    LEDGER[CFO ledger & budgets]
    PROV{{AgentProvider}}
  end

  subgraph Providers
    CC[claude-code<br/>spawns `claude -p`]
    MOCK[mock<br/>scripted scenario]
    REPLAY[replay<br/>events.jsonl]
  end

  FS[(runs/&lt;id&gt;/workspace<br/>uploads · artifacts · site)]

  UI -- commands --> WS
  UI -- create run / upload --> API
  WS -- events --> Store
  API --> ORCH
  WS --> ORCH
  ORCH --> PROV
  PROV --> CC & MOCK & REPLAY
  CC -- tool calls --> MCP
  MCP --> ORCH
  CC -- reads/writes --> FS
  ORCH --> BUS --> LOG
  BUS --> WS
  BUS --> LEDGER
  API -- static /runs --> FS
```

ASCII version:

```
 Browser ──REST──▶ Fastify API ─┐
    ▲  └──WS cmds──▶ WS hub ────┤
    │                           ▼
    │              ┌──── Orchestrator runtime ────┐
    │              │ scheduler · ticket engine    │
    │              │ review loop · CEO messaging  │
    │              └──────┬───────────────▲───────┘
    │                     │ startTurn     │ company tool calls
    │                     ▼               │
    │              AgentProvider ──▶ claude -p (per agent) ──▶ MCP /mcp
    │               (claude-code│mock│replay)        │
    │                     │ AgentEvents             └─▶ workspace files
    │                     ▼
    └──── WS events ◀── Event bus ──▶ events.jsonl  (+ ledger)
```

## Components

| Component | Responsibility |
|---|---|
| **REST API** | Create runs, upload photos, fetch snapshots and event history, serve artifacts as static files, health check |
| **WebSocket hub** | Push every event to subscribed clients. Receive CEO commands (chat, DM, approve, review, interrupt). |
| **Orchestrator runtime** | The deterministic "company OS". Owns the run phase, the org, ticket state, dependency resolution, the scheduler (max 3 concurrent turns), the review loop and message routing. It calls the LLM through providers but never trusts the LLM to keep state. |
| **Orchestrator agent** | The LLM side of the Chief of Staff: designs the org, plans tickets, reviews final output, answers the CEO. Runs as a normal agent with extra company tools. |
| **AgentProvider** | Runs one agent turn and yields `AgentEvent`s. Swappable: `claude-code` / `mock` / `replay`. |
| **Company tools (MCP)** | How agents act on the company: `create_ticket`, `submit_artifact`, `update_status`, `ask_manager`, … Each call is checked against the calling agent's permissions, then turned into domain events. |
| **Event bus** | Appends to `events.jsonl` (with `seq`), updates in-memory state, fans out to the WebSocket hub and ledger. |
| **CFO ledger** | Records the cost of every turn, enforces department and agent budgets, emits `budget.warning` and `budget.exceeded`. |
| **Workspace** | Per-run folder holding uploads, artifacts and the generated site. Served read-only at `/runs/<runId>/…`. |

## Main flow

```mermaid
sequenceDiagram
  actor CEO
  participant Web
  participant Srv as Server (runtime)
  participant O as Orchestrator agent
  participant A as Role agents
  CEO->>Web: API key (or demo) + brief + files + deliverables
  Web->>Srv: POST /api/runs {start:false}, POST /uploads, POST /start
  Srv->>Srv: memory.added (context, deliverables)
  Srv->>O: turn per CEO message (Team page chat)
  O->>Srv: propose_role ×N, finalize_org (MCP)
  Srv-->>Web: org.role_proposed ×N (live), org.proposal_ready
  CEO->>Web: Approve org
  Web->>Srv: ws org.approve
  Srv-->>Web: agent.hired ×N
  Srv->>O: turn: "plan the work"
  O->>Srv: create_ticket ×M (MCP)
  Srv-->>Web: ticket.created ×M
  loop scheduler (≤3 concurrent)
    Srv->>A: turn: work ticket T
    A-->>Srv: tool_started / tool_completed / thought
    A->>Srv: submit_artifact (MCP)
    Srv-->>Web: artifact.submitted
    Srv-->>Web: agent.update (about once a minute, and at turn end)
    Srv->>O: review request (or the department lead)
    O->>Srv: review_artifact approve | changes
    Srv-->>Web: agent.update from the Chief of Staff ("X finished T3…")
  end
  CEO->>Web: "Ask for changes" on an update
  Web->>Srv: update.respond redo + notes
  Srv->>A: revision turn (--resume), feedback saved to memory
  Srv->>O: write the launch report
  Srv-->>Web: report.published, chat.message to the CEO (wrap-up)
```

## Sessions, memory and live updates

- **Sessions.** A run is one business idea. `run.created` records the owner (the `x-corp-user` name), title, deliverables and billing (`api_key` or `demo`). `GET /api/runs` lists only the caller's sessions.
- **Memory.** `runtime/memory.ts` writes `memory.added` events: the brief and deliverables at creation, uploaded documents, the approved team, CEO feedback (reviews, redos, likes), agents' own `remember` calls, and a one-line result per approved ticket. `memoryForPrompt()` puts the most relevant entries (always the brief, deliverables and feedback) into every agent's system prompt; agents can `recall` the rest.
- **Live updates.** `runtime/updates.ts` keeps a small digest per working agent (tool labels and artifacts since its last update). A per-run clock flushes digests older than `UPDATE_INTERVAL_MS` as `agent.update`; the end of a turn flushes a final one with the agent's closing line. Built from events already produced, so it adds no LLM calls.
- **Redo.** `update.respond {redo}` → `respondToUpdate()`: reviewable or finished tickets get `applyReview(changes_requested, by ceo)` (revision turn + downstream refresh); a ticket still in progress is marked and redone as soon as the current pass is submitted.
- **Persistence seam.** All reads and writes of the log go through `EventStore` (`persistence.ts`; today `JsonlEventStore`). Swapping in a database means implementing `append`, `readAll` and `exists`.

## Who owns state

**The runtime owns all state.** Agents only *request* changes through company tools, and the runtime validates them. For example, an agent can't mark its own ticket `done`; it can only submit an artifact for review. This prevents runaway loops and "fake progress", and means a crashed agent process never corrupts the company.

## Provider abstraction

```ts
interface AgentProvider {
  startTurn(input: TurnInput, signal: AbortSignal): AsyncIterable<AgentEvent>;
}
interface TurnInput {
  runId: string; agent: Agent; prompt: string;
  resumeSessionId?: string;            // follow-up turns, DMs, revisions
  jsonSchema?: object;                 // structured output (org design)
}
type AgentEvent =
  | { kind: "session"; sessionId: string; model: string }
  | { kind: "thought"; text: string }                       // assistant text or progress notes
  | { kind: "tool_started"; toolUseId: string; tool: string; input: unknown }
  | { kind: "tool_completed"; toolUseId: string; ok: boolean; summary: string }
  | { kind: "rate_limit"; window: string; status: string; resetsAt: number }
  | { kind: "turn_completed"; ok: boolean; result: string; costUsd: number;
      durationMs: number; numTurns: number; structured?: unknown };
```

The runtime converts `AgentEvent`s into domain events (`agent.thought`, `agent.tool_started`, …). See [06-api-and-events.md](06-api-and-events.md).

## Run folder layout

```
runs/<runId>/
  events.jsonl                 # append-only log = source of truth = replay file
  meta.json                    # pitch, provider, createdAt (never the API key)
  mcp/<agentId>.json           # generated --mcp-config per agent
  workspace/
    uploads/photo-1.jpg …      # CEO's photos; documents as 1-notes.md, 2-menu.pdf …
    wiki/company.md            # charter written by the Orchestrator
    wiki/team.md               # onboarding packets written by HR
    agents/<agentId>/          # each agent's working directory (its cwd)
    artifacts/                 # submitted deliverables (copied on submit)
      research.md copy.md captions.json pricing.csv pricing.md
      promo.mp4 launch-report.md
    site/index.html            # landing page (served at /runs/<runId>/site/)
```

## Security model (demo level)

- Agents run as normal user processes with **no bypass mode**. We use `--permission-mode dontAsk`, so any tool not pre-allowed is denied without a prompt.
- **Built-in tools are whitelisted per role** (`--tools` limits what's available, `--allowedTools` pre-approves it). Bash is only granted as `Bash(ffmpeg:*)` to the Video Producer.
- Each agent's `cwd` is its own workspace folder, and `--add-dir` gives access only to `uploads/` and `artifacts/` where needed.
- `--strict-mcp-config` and `--setting-sources project` keep the user's personal Claude Code config (hooks, MCP servers, CLAUDE.md) out of agent sessions.
- The MCP endpoint only listens on localhost and requires a per-run random token. The agent's identity comes from the token, not from what the model claims.
- Budgets: `--max-budget-usd` per turn, plus the ledger's agent, department and run caps.
- **API keys:** the CEO's key (Anthropic, Gemini, OpenAI or OpenRouter) is checked once against its vendor, then held only in the run's in-memory handle and used by the server's own API calls. It's never in `events.jsonl`, `summary.json`, logs or error messages (errors are scrubbed). After a restart the session waits for the key again. `claude -p` instead of a key runs headless Claude Code on the machine's own login, and is only allowed on a loopback server unless `LOCAL_CLAUDE=1`.
- **Agent-made files on their own origin.** Sites, deliverables and uploads are served by a second listener on `FILES_PORT` (default `PORT + 1`); the API answers `/runs/…` with a redirect there. An agent's HTML can't read the app's `localStorage` (where a key may be remembered), and the viewer iframes are sandboxed as well.
- **Login** is a name only, used to group sessions. Session routes and the WebSocket check it against the session's owner (the browser sends `x-corp-user`, or `?user=` on the WebSocket), which keeps sessions apart but is not authentication. Real auth is v1.
- **Storage.** Each session is an append-only `events.jsonl` (written through one ordered stream, never blocking the event loop) plus a small `summary.json` for the Sessions list. At boot, finished sessions are only indexed; their logs are read the first time someone opens them. Unfinished sessions load at boot and get their interrupted work back: in-progress tickets return to the queue, and CEO messages that never got a reply are queued again.
