# 06 · API and events

All schemas are zod definitions in `packages/shared/src/protocol.ts`. The server validates everything that comes in, and the web app validates everything that arrives over the WebSocket.

## REST (`/api`)

Every request may carry `x-corp-user: <handle>` (set by the web app after the name-only login). It scopes `GET /api/runs` to that person's sessions. There is no authentication yet.

| Method & path | Body / query | Returns |
|---|---|---|
| `GET /api/health` | | `{ provider, claudeAuthOk, ffmpegOk, version }` |
| `GET /api/roles` | | The role catalog |
| `GET /api/deliverables` | | The deliverable catalog (`DELIVERABLES`: id, label, description, roles it implies) shown as tiles on the New session page |
| `GET /api/runs` | | Sessions owned by `x-corp-user`: `[{ id, title, companyName, phase, billing, owner, agents, ticketsDone, ticketsTotal, costUsd, needsKey, createdAt, lastTs }]` |
| `POST /api/keys/check` | `{ apiKey }` | `{ ok, error? }`. Checks the `sk-ant-` format, then makes one free `GET /v1/models?limit=1` call to Anthropic. The key is not stored. |
| `POST /api/runs` | `{ pitch, title?, deliverables?: string[], apiKey?, provider?, start? }` | `{ runId }`. With `apiKey` the session runs real Claude agents billed to that key (`billing: "api_key"`); without it, free scripted demo agents (`billing: "demo"`). The pitch and each deliverable are saved to session memory. `start: false` creates the session without starting the Chief of Staff, so files can be uploaded first. |
| `POST /api/runs/:runId/uploads` | multipart field `files` (≤4 photos jpg/png/webp + ≤4 documents pdf/txt/md/csv/json, ≤10 MB each) | `{ uploads: Upload[] }`. Documents are also noted in memory. |
| `POST /api/runs/:runId/start` | | `{ ok }`. Sends the brief (plus "I've attached N files") to the Chief of Staff. |
| `PUT /api/runs/:runId/key` | `{ apiKey }` | `{ ok }`. Re-attaches a key after a server restart (keys live only in server memory). |
| `GET /api/runs/:runId` | | Snapshot `{ state, lastSeq, needsKey }` |
| `GET /api/runs/:runId/events?since=<seq>` | | `Event[]` (catch-up after a reconnect) |
| `POST /api/runs/:runId/replay` | `{ speed? }` | `{ runId: <new replay run> }` |
| `GET /runs/:runId/…` | | `302` to the files origin (`FILES_PORT`), which serves the run workspace: artifacts, `site/index.html`, uploads. Agent folders, the event log and MCP config are never served. |
| `POST /api/runs/:runId/command` | any non-subscribe `Command` (JSON) | `{ ok }` or `409 { error }`. Same dispatcher as the WebSocket. |
| `POST /mcp` | MCP Streamable HTTP, `Authorization: Bearer <agent token>` | Company tools (see [05-agent-runtime.md](05-agent-runtime.md) §3) |

### API keys

- `POST /api/keys/check { apiKey }` → `{ ok, engine: "api" | "local", label, vendor?, models?: { fast, strong } }` or `400 { error }`. Any Anthropic, Gemini, OpenAI or OpenRouter key, or the literal `claude -p` (headless Claude on the server machine).
- The key is held only in the run's in-memory handle and used for the server's calls to that vendor. It is never written to `events.jsonl`, `summary.json`, logs or any file; error text is scrubbed of it. `PUT /key` after a restart must be a key from the same vendor.
- After a server restart, key sessions report `needsKey: true` and the scheduler holds them until `PUT /key`.
- The browser keeps the key only if the user ticks **Remember on this device** (`localStorage`).

## WebSocket (`/ws`)

### Client → server commands

```ts
type Command =
  | { type: "subscribe"; runId: string; sinceSeq?: number }
  | { type: "chat.send"; runId: string; to: "orchestrator" | string /*agentId*/; text: string }
  | { type: "agent.request_status"; runId: string; agentId: string }
  | { type: "agent.interrupt"; runId: string; agentId: string }
  | { type: "org.approve"; runId: string; removeRoles?: string[]; addRoles?: string[] }
  | { type: "artifact.review"; runId: string; artifactId: string;
      verdict: "approved" | "changes_requested"; notes?: string }
  | { type: "org.skip_questions"; runId: string }   // "Skip questions"
  | { type: "update.respond"; runId: string; updateId: string;
      verdict: "liked" | "redo"; text?: string }     // act on a live update
  | { type: "memory.add"; runId: string; text: string } // CEO adds a fact
  | { type: "run.pause" | "run.resume"; runId: string };
```

The server answers each command with `{ type: "ack", ok, error? }`, and any state changes arrive as events.

### Server → client: event envelope

```ts
interface Event<T extends string = string, P = unknown> {
  id: string;        // evt_xxxx
  runId: string;
  seq: number;       // strictly increasing per run; used for catch-up + replay
  ts: string;        // ISO time
  type: T;
  payload: P;
}
```

The same envelope is one line in `events.jsonl`.

### Event catalog

| Type | Payload | Shows up in the UI as |
|---|---|---|
| `run.created` | `{ pitch, provider, budgetUsd, owner?, title?, deliverables?, billing? }` | Session appears under All sessions; brief card on Team |
| `run.phase_changed` | `{ from, to }` | Phase steps in the status bar (Brief → Team → Work → Launch); Team → Floor redirect |
| `upload.added` | `{ upload }` | File chips on the brief card |
| `chat.message` | `ChatMessage` | Chief of Staff thread / agent conversation; toast + bell when addressed to the CEO |
| `org.role_proposed` | `{ roleId, title, department, reason, reportsTo, custom? }` | Role card streams into the Team tree with its reason |
| `org.role_withdrawn` | `{ roleId, reason }` | Card fades out |
| `org.proposal_ready` | `{ companyName, charterPath, roles: string[] }` | Company name, "Approve N and start work" enabled, toast if not on Team |
| `org.approved` | `{ roles: string[] }` | Navigate to the Floor |
| `agent.hired` | `{ agent: Agent }` | Figure appears on its pedestal; hired tree on Team |
| `agent.status_changed` | `{ agentId, status, activity }` | Status disc colour, activity line on the nameplate |
| `agent.turn_started` | `{ agentId, ticketId?, purpose: "ticket"\|"review"\|"message"\|"plan", model }` | Tangerine disc, glowing laptop, bob; "N working now" |
| `agent.thought` | `{ agentId, text }` | No longer emitted (old logs may contain it) |
| `agent.tool_started` | `{ agentId, toolUseId, tool, label }` | Activity line; "Recent steps" on the agent page; feeds the next update |
| `agent.tool_completed` | `{ agentId, toolUseId, ok }` | Step marked done/failed on the agent page |
| `agent.turn_completed` | `{ agentId, ok, costUsd, durationMs, numTurns }` | Live state ends; cost added |
| `ticket.created` | `{ ticket: Ticket }` | Card on the Board; "Their tickets" on the agent page |
| `ticket.assigned` | `{ ticketId, ownerId }` | Owner changes on the Board |
| `ticket.status_changed` | `{ ticketId, from, to, note? }` | Board column; green disc once all of an agent's tickets are done |
| `artifact.submitted` | `{ artifact: Artifact }` | Deliverables page; artifact chip in the next update |
| `artifact.reviewed` | `{ artifactId, verdict, by, notes? }` | Approved / Changes pill; Chief of Staff milestone |
| `ledger.entry` | `LedgerEntry` | Cost pill, Costs page |
| `budget.warning` | `{ scope: "agent"\|"department"\|"run", id, spentUsd, capUsd }` | Toast |
| `budget.exceeded` | same | Toast; the ticket is blocked |
| `usage.rate_limit` | `{ window: "five_hour", status, resetsAt }` | Toast |
| `memory.added` | `{ entry: MemoryEntry }` (`kind`: context, deliverable, decision, feedback, result, note) | Memory page; injected into every later agent prompt |
| `agent.update` | `{ update: AgentUpdate }` (summary, steps, artifactIds, `final`, ticketId) | Live updates feed, a bubble over the agent on the 3D floor, a dot travelling up to their manager |
| `update.responded` | `{ updateId, verdict, text? }` | "You liked this" / "You asked for a redo" on the update; a redo reopens the ticket |
| `report.published` | `{ artifactId }` | Launch report unlocked, "Launch complete" card on the Floor, toast |
| `system.error` | `{ message, agentId?, ticketId? }` | Toast; agent shows the error status |

### Tool label mapping (for `agent.tool_started.label`)

| Raw tool name | Label | Icon |
|---|---|---|
| `WebSearch` | "Searching the web" | search |
| `WebFetch` | "Reading a page" | globe |
| `Bash` (ffmpeg) | "Rendering video" | clapperboard |
| `Write` / `Edit` | "Writing {basename}" | file-pen |
| `Read` | "Reading {basename}" | file-text |
| `mcp__company__submit_artifact` | "Submitting {title}" | send |
| `mcp__company__create_ticket` | "Delegating a ticket" | plane |
| `mcp__company__ask_manager` | "Asking {manager}" | message-circle |
| `mcp__company__propose_role` | "Hiring a {title}" | user-plus |
| `mcp__company__review_artifact` | "Reviewing" | stamp |
| other `mcp__company__*` | humanized name | sparkles |

## Folding events into state

`packages/shared/src/reducer.ts` exports `applyEvent(state, event) → state`. It's a pure function, and both sides use it:
- The **server** keeps the authoritative state in memory by applying each event as it's appended.
- The **web store** applies each event it receives. On reconnect, it fetches `/events?since=lastSeq`.
- **Replay** is just re-emitting events, so it renders exactly the same as the live run.
