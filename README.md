# Corp City

Describe a business. Watch a company build it. Design docs: [docs/](docs/README.md).

![The Corp City floor: a Chief of Staff and four agents working in their reporting hierarchy, with the live updates feed](docs/screenshots/floor.png)

## Run it

```bash
npm install
cp .env.example .env            # defaults are fine; no key needed for demo agents
npm run dev:server              # API + WebSocket on http://127.0.0.1:8787
npm run dev:web                 # the website on http://127.0.0.1:5180 (proxies /api, /ws, /runs)
```

Open http://127.0.0.1:5180:

1. **Landing page** explains the project → **Start a session**.
2. **Log in** with just a name (no authentication yet; sessions are grouped by name).
3. **New session**: paste an API key from Anthropic, Google Gemini, OpenAI, OpenRouter or Groq (**Check key** shows which models it gets; optionally **Remember on this device**), type `claude -p` to run headless Claude Code on this computer's own login, or switch to **free demo agents**. Describe the business, attach photos/documents, tick the deliverables you need. Pick an **example business** (the candle shop has full demo content) to fill everything in. A **Your likely team** panel on the right builds as you tick deliverables.
4. **Team**: the Chief of Staff proposes roles one by one with a reason each. Remove or add roles, then **Approve and start work**.
5. **Floor**: the org in 3D, in its reporting hierarchy, with a live updates feed. Every agent posts what it did about once a minute. Click an update to open that agent, **Ask for changes** to send work back, or talk to them directly.
6. When everything is approved, the Chief of Staff messages you and the **Launch report** opens up.

Every session has its own memory (brief, deliverables, decisions, your feedback, approved results) that agents read before each step. **All sessions** lists your businesses; **New session** starts another.

### Keys and cost

- With an API key, the server calls that key's vendor directly (Anthropic, Gemini, OpenAI, OpenRouter or Groq) and usage is billed to that key. Typing `claude -p` instead runs agents as headless Claude Code processes on this computer's own Claude login. The key stays in server memory only: never written to `runs/`, logs or events. After a server restart, the session asks for it again.
- Without a key, scripted demo agents run the candle scenario for free; costs shown are labelled "simulated".
- `MOCK_SPEED=0.25 npm run dev:server` slows demo agents down for narrating. `UPDATE_INTERVAL_MS` changes the live-update cadence (default 60000; demo agents post every couple of seconds).

## Commands

| Command | What it does | Credits |
|---|---|---|
| `npm run e2e` | Full demo-agent run: brief → team → tickets → site → launch report | 0 |
| `npm run e2e -- --redo` | Same, and the CEO answers the copywriter's update with a redo | 0 |
| `npm run e2e -- --reject` | Same, and the CEO rejects the first copy (revision flows to the site) | 0 |
| `KEY_FOR_E2E=<any supported key> npm run e2e -- --until proposal` | One live Chief of Staff turn on your key (Anthropic, Gemini, OpenAI, OpenRouter or Groq), stops before hiring | tiny |
| `npm run e2e -- --provider claude-code --until proposal` | Same, using the local `claude` CLI login instead of a key | tiny |
| `npm run e2e -- --photos ~/Pictures/candles` | Use your own photos (otherwise placeholders are generated) | |
| `curl -XPOST :8787/api/runs/<id>/replay -d '{"speed":2}' -H 'content-type: application/json'` | Replay a recorded run (stage fallback) | 0 |

`npm run typecheck` checks the shared, server and web packages. With both dev servers up, `PHOTOS=<dir> npx tsx scripts/shoot.ts` drives the whole site in headless Chromium on demo agents and saves screenshots to `.impeccable/review/` (`SIZE=1920x1080` for projector size).

## Repository structure

An npm-workspaces monorepo in TypeScript: one shared package, two apps (API server and website), dev scripts, design docs, and a `runs/` folder where every session is stored on disk.

```text
corp_city/
├── package.json            # workspace root: packages/*, apps/*; dev/typecheck/e2e scripts
├── tsconfig.base.json      # strict TS settings every package extends (noEmit; tsx/Vite run the .ts directly)
├── .env.example            # every server setting with its default (copy to .env)
├── packages/
│   └── shared/             # @corp/shared: domain types, events, reducer, role catalog, key detection
├── apps/
│   ├── server/             # @corp/server: Fastify API + WebSocket + MCP, agent runtime, providers
│   └── web/                # @corp/web: React 19 + Vite site, 3D floor (react-three-fiber)
├── scripts/                # e2e driver, screenshot tour, console-error checker
├── docs/                   # design docs 01–09 (start at docs/README.md)
├── runs/                   # one folder per session (gitignored, created at boot)
├── images/                 # sample candle photos for the demo business (gitignored)
├── DESIGN.md               # the shipped design system (palette, type, 3D floor)
├── PRODUCT.md              # who it's for, what success looks like
└── .impeccable/            # design-tool state and review screenshots (not used at runtime)
```

### How the pieces fit

```text
 browser (apps/web, :5180)
   │  REST /api/*   WebSocket /ws   files /runs/*   ← Vite dev proxy
   ▼
 apps/server (:8787) ── routes.ts / ws.ts ──► commands.ts ──► runtime/workflow.ts (company rules)
   │                                                              ▲
   │   runtime/scheduler.ts picks the next agent turn ──► provider (api | claude-code | mock | replay)
   │                                                              │
   │                         agents act only through runtime/tools.ts (direct calls, or MCP for claude-code)
   ▼
 runs/<runId>/events.jsonl  ← every change is an event; state = reducer(events), on server and in browser
 files server (:8788)       ← agent-made HTML/docs on a separate origin
```

The core idea is **event sourcing**: nothing mutates state directly. Workflow code emits events (`ticket.created`, `agent.tool_started`, `artifact.submitted`, …), the server appends them to the session's log and broadcasts them over the WebSocket, and both sides fold them with the same pure reducer from `packages/shared`. That one log drives the UI, the live updates, session memory, the cost ledger, restart recovery and replay.

### `packages/shared` (`@corp/shared`)

Code used by both the server and the browser. Depends only on `zod`.

| File | What's in it |
|---|---|
| `src/index.ts` | Re-exports everything below. |
| `src/domain.ts` | Core types: `RunState`, `Agent`, `Ticket`, `Artifact`, `Message`, `Memory`, ledger entries, run phases, provider and vendor names. |
| `src/events.ts` | The event catalog: every event type and its payload (`EventMap`). |
| `src/reducer.ts` | `applyEvent(state, event)`: the pure fold from events to `RunState`. The server uses it as the source of truth; the web store replays the same events with it. |
| `src/protocol.ts` | WebSocket frames: CEO commands (client → server) and server → client messages. |
| `src/roles.ts` | Role catalog (Chief of Staff, CFO, copywriter, web developer, …: mandate, department, tools, model tier), the `DELIVERABLES` the CEO can tick, and the keyword hints that pre-tick them from the pitch. |
| `src/vendors.ts` | `detectKey()`: maps a pasted key's prefix to an engine/vendor (`sk-ant-` Anthropic, `AIza`/`AQ.` Gemini, `sk-` OpenAI, `sk-or-` OpenRouter, `gsk_` Groq, or `claude -p` for local Claude Code). |
| `src/artifactData.ts` | Small structured shapes an agent may attach to a deliverable (prices, palette, checklist…) so the UI can draw it. |
| `src/labels.ts` | Human-readable labels and icon keys for raw tool names. |

### `apps/server` (`@corp/server`)

Node + Fastify, run directly from TypeScript with `tsx` (`npm run dev:server` watches; `npm start` in `apps/server` doesn't). Reads `.env` from the repo root if present.

**Entry and infrastructure**

| File | Role |
|---|---|
| `src/index.ts` | Boots Fastify (multipart uploads, WebSocket), registers routes/WS/MCP/file redirect, reloads unfinished sessions from disk and repairs interrupted turns, starts the files server, handles graceful shutdown. |
| `src/config.ts` | All settings from env vars with defaults (ports, provider, live profile, concurrency, review mode, budget, timeouts, mock speed, `runs/` path). |
| `src/routes.ts` | REST API: `/api/health`, `/api/roles`, `/api/deliverables`, `/api/keys/check`, `/api/runs` (list/create), `/api/runs/:id` (state, `events?since=`, `start`, `key`, `uploads`, `command`, `replay`). |
| `src/ws.ts` | `/ws` hub: subscribes a browser to a session, streams its events, accepts commands. The user name comes in as `?user=`. |
| `src/commands.ts` | One dispatcher for every CEO command (approve team, reject work, like/redo an update, message an agent…), shared by WebSocket and REST. Also `repairAfterRestart`. |
| `src/mcp.ts` | Company tools over MCP Streamable HTTP for Claude Code agents. Stateless; the agent is identified by its bearer token, never by tool arguments. |
| `src/files.ts` | Serves agent-made files (sites, deliverables, uploads) on a second port. `/runs/<id>/…` on the API redirects there, so agent HTML never shares the app's origin or its `localStorage`. |
| `src/runHandle.ts` | `RunHandle`: one live session in memory: state, event log writer, listeners, agent job queues, running turns, auth tokens, and the API key (memory only). Creates the session folder layout. |
| `src/store.ts` | All sessions: indexes every `runs/*/summary.json` at boot, loads full event logs lazily on open, flushes on shutdown. |
| `src/persistence.ts` | `EventStore` seam: today one append-only JSONL file per session; a SQLite/Postgres adapter would implement the same interface. |
| `src/summary.ts` | The small per-session `summary.json` the Sessions list reads (title, phase, provider, cost) so listing doesn't load every log. |
| `src/replay.ts` | Re-emits a recorded session as a new one with its original (scaled) timing. No agents run. |
| `src/ids.ts` | Prefixed short IDs (`run_`, `agt_`, `tkt_`, `art_`…) and secret tokens. |

**`src/runtime/`: the company itself**

| File | Role |
|---|---|
| `workflow.ts` | Deterministic company rules: charter, hiring, tickets and dependencies, review and revisions, wrap-up, launch report, messaging the CEO. Agents and tools call into it; it emits the events. |
| `scheduler.ts` | Decides what runs next (respecting `MAX_CONCURRENT`, dependencies, budget), builds each turn's input, runs it on the session's provider, and records results, costs and failures. Writes per-agent MCP configs for Claude Code. |
| `tools.ts` | The company tools agents use: read the wiki/charter/inputs, propose roles, create tickets, `submit_artifact`, review, message, read uploads… Each tool is a zod schema plus a handler. The only way agents change anything. |
| `prompts.ts` | Prompt builders for every turn type (pitch → team proposal, planning, ticket work, review, message reply, nudges, revisions), including memory and deliverables. |
| `memory.ts` | Session memory (brief, deliverables, decisions, CEO feedback, approved results) stored as events and injected into prompts. |
| `review.ts` | Automatic quality check on live runs: free file checks first, then one cheap structured model call against the acceptance criteria on a ticket's first version. |
| `updates.ts` | The roughly once-a-minute agent updates, built from each agent's own tool calls (no extra model calls). |
| `video.ts` | Fixed ffmpeg recipe for the optional promo video deliverable. |

**`src/providers/`: what actually runs an agent turn**

| File | Role |
|---|---|
| `types.ts` | The `AgentProvider` interface (a turn in, a stream of `AgentEvent`s out) and `TurnInput`. |
| `api.ts` | `api` provider: a short tool loop calling the vendor of the CEO's key directly. |
| `claudeCode.ts` | `claude-code` provider: spawns headless `claude -p --output-format stream-json` with the company tools over MCP; scrubs the key from errors. |
| `mock.ts` | `mock` provider: scripted demo agents that go through the real scheduler and tools, minus the LLM. Free and deterministic; used by `npm run e2e`. |
| `llm/index.ts` | `checkKey()` (detect the vendor, verify the key with one cheap call, pick a fast and a strong model) and `makeClient()`. |
| `llm/types.ts` | `LlmClient`: one small chat-with-tools interface over every vendor. |
| `llm/anthropic.ts` | Anthropic Messages API via the official SDK, with prompt caching. |
| `llm/gemini.ts` | Gemini `generateContent` REST adapter and model picking. |
| `llm/openai.ts` | OpenAI Chat Completions adapter, also used for OpenRouter and Groq (same wire format). |
| `llm/http.ts` | `fetch` with retries on 429/5xx, backoff and abort. |
| `llm/schema.ts` | Converts the tools' zod schemas to JSON Schema for function calling. |
| `llm/pricing.ts` | Per-model list prices for cost estimates (`PRICE_IN`/`PRICE_OUT` override). |

**`src/scenarios/candle.ts`:** content the mock provider writes: candle-specific when the pitch mentions candles, generic otherwise.

### `apps/web` (`@corp/web`)

React 19 + Vite + Tailwind v4, Zustand store, react-three-fiber for the 3D floor. The dev server (`vite.config.ts`) runs on `:5180` and proxies `/api`, `/ws` and `/runs` to the API (`CORP_SERVER` to point it elsewhere).

| Path | What's there |
|---|---|
| `index.html`, `src/main.tsx`, `src/App.tsx` | HTML shell (sets the theme before first paint), React mount, and the router: `/`, `/login`, `/sessions`, `/new`, and `/s/:runId/…` for one session. |
| `src/pages/` | Pages outside a session: `Landing.tsx` (explainer + sample floor), `Account.tsx` (name-only login, Sessions list), `NewSession.tsx` (key, pitch, uploads, deliverables), `newSessionParts.tsx` (example businesses, live "your likely team" preview). |
| `src/session/` | Pages inside a session, under `SessionLayout.tsx` (sidebar, phase bar, notifications): `TeamPage` (approve roles), `FloorPage` (3D org + live updates feed), `AgentPage` (one agent: work, updates, chat, redo), `WorkPages` (deliverables list, single deliverable, ticket board), `MorePages` (Chief of Staff inbox, memory, costs, launch report), `UpdateCard`. |
| `src/floor3d/` | `Floor3D.tsx` draws the org as a clay model (rank = terrace height, lines = reporting, colours = live/done); `model.ts` turns session state (or the landing sample) into what gets drawn. |
| `src/store/runStore.ts` | Zustand store: loads a session, keeps the WebSocket open, folds incoming events with the shared reducer, sends commands, holds toasts and notes. |
| `src/lib/` | `api.ts` (REST client, file URLs), `user.ts` (login name, optional remembered key), `theme.ts` (light/dark/system), `connectors.ts` (simulated "send to Notion / Google Docs / Canva…" hand-offs, browser only), `dept.ts` (department colours for WebGL), `format.ts` (money, time, labels), `icons.tsx`. |
| `src/ui/` | Shared components: `ArtifactContent` and `Markdown` (render deliverables), `visuals/` (draw deliverables as charts, paint chips, checklists from parsed content), `Avatar`, `Brand`, `Composer`, `Connectors`, `Toasts`, `ThemeToggle`, `status.ts` (status/phase words and tones). |
| `src/theme/tokens.css` | Design tokens (colours, departments, shadows, type) for light and dark; documented in `DESIGN.md`. |

### `scripts/`

| File | What it does |
|---|---|
| `e2e.ts` | `npm run e2e`: drives a full session through the API (pitch → team approval → optional rejection/redo → launch report) on mock agents, or one live turn with `KEY_FOR_E2E` / `--provider claude-code`. |
| `shoot.ts` | Dev-only: drives headless Chromium through a mock session and saves screenshots of every page to `.impeccable/review/`. |
| `console.ts` | Dev-only: opens a URL in headless Chromium and prints console errors and uncaught exceptions. |

### `docs/`

The design docs, in reading order: vision, architecture, tech stack, domain model, agent runtime, API and events, frontend, demo script, build plan. [docs/README.md](docs/README.md) has the index and a glossary (CEO, Orchestrator, role, ticket, artifact, run vs. session, provider, ledger…).

### `runs/`: what a session looks like on disk

Created at server boot (`RUNS_DIR` to move it), gitignored. One folder per session, named by run ID:

```text
runs/run_xxxxxxxx/
├── events.jsonl        # the append-only event log: the session's source of truth
├── summary.json        # small index record for the Sessions list
├── mcp/<agentId>.json  # MCP config per agent (Claude Code sessions only)
└── workspace/          # the company's shared files (served on the files port)
    ├── wiki/           # company.md (charter), team.md…: pages agents read
    ├── uploads/        # photos and documents the CEO attached
    ├── agents/<id>/    # each agent's working directory
    ├── artifacts/      # submitted deliverables (research.md, pricing.csv, launch-report.md…)
    └── site/           # the generated landing page (index.html + assets)
```

Deleting a session's folder removes it. API keys are never written here.

Inspired by [claude-clan](https://github.com/mittal-parth/claude-clan). Independent build; no code reused.
