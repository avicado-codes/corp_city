# 03 · Tech stack

Everything is TypeScript, so the server, web app and shared protocol use the same types.

## Workspace

| Choice | Why |
|---|---|
| **npm workspaces** (`apps/server`, `apps/web`, `packages/shared`) | Comes with Node, so nothing extra to install tonight. pnpm isn't on the machine. |
| **Node 24** | Already installed. Native `fetch`, `AbortController`, good `child_process` streaming. |
| **TypeScript 5**, run with **tsx** in dev | No build step for the server. Fast restarts. |
| **zod** in `packages/shared` | One schema per event or command: validates WebSocket traffic, typed on both sides, and generates the JSON Schema passed to `--json-schema`. |

## Server: `apps/server`

| Choice | Why |
|---|---|
| **Fastify** | Fast, typed, built-in plugins. One process serves REST, WebSocket, static files and MCP. |
| **@fastify/websocket** | Pushes events to the browser. |
| **@fastify/multipart** | Photo uploads. |
| **@fastify/static** | Serves `runs/<id>/workspace` (artifacts, video, landing page). |
| **@modelcontextprotocol/sdk** (Streamable HTTP transport) | Exposes company tools to headless Claude Code agents through `--mcp-config`. |
| **node:child_process** `spawn` + line-split stdout | Runs `claude -p --output-format stream-json`, one JSON message per line. |
| **Append-only JSONL + in-memory state** | Zero setup. The log doubles as the replay file. Postgres or SQLite are a v1 concern. |
| **nanoid** | Readable IDs with prefixes (`agt_…`, `tkt_…`). |
| **ffmpeg** (system) | The Video Producer's only shell tool. Install with `sudo apt install ffmpeg`. |

## Agent runtime

| Choice | Why |
|---|---|
| **Headless Claude Code** (`claude -p`) on the user's Pro login | No API key needed. Comes with web search, file edit and Bash tools, plus streaming JSON events and session resume. Verified working: `apiKeySource: none`, and the `result` message carries `total_cost_usd`. |
| Models via aliases: **`sonnet`** for the Orchestrator, leads, web dev and video; **`haiku`** for HR, the analyst and the CFO | Saves Pro usage. `haiku` resolved to `claude-haiku-5-5` in the smoke test. `opus` is kept for a "max quality" toggle. |
| `--effort low/medium` per role | Shorter turns, which matters for a 2–3 minute live demo. |
| **mock** and **replay** providers | Build and test the whole UI without spending usage, and fall back on stage if needed. |

## Web: `apps/web`

| Choice | Why |
|---|---|
| **Vite + React 19 + TypeScript** | Fast dev server; proxies `/api`, `/ws`, `/runs` to `:8787`. |
| **Tailwind CSS v4** | Quick, consistent styling from design tokens. |
| **Framer Motion** | Role cards streaming into the team tree, page and toast transitions. |
| **three.js + @react-three/fiber + drei** | The 3D floor: the org chart as clay terraces with reporting lines, live state and update bubbles. drei gives `RoundedBox`, `Html` nameplates, `ContactShadows`, `Grid`, `QuadraticBezierLine`, `OrbitControls`. Lazy-loaded so other pages stay light. |
| **Zustand** | One store; `applyEvent(event)` folds events into state, using the same reducer logic as the server. |
| **React Router** | One route per activity: `/`, `/login`, `/sessions`, `/new`, and `/s/:runId/{team,floor,agents/:id,chief,work,work/:artifactId,board,memory,costs,report}`. |
| **react-markdown** | Renders Markdown artifacts and agent transcripts. |
| **lucide-react** | Tool icons (search, file, film, globe, calculator). |
| 3D built from **primitives**, no model files | Pedestals, figures, desks and laptops are rounded boxes, capsules and spheres, so there are no assets to license or download, and no CDN (no drei `Text`, no HDR maps). Avatars in 2D views are drawn in code. |

## Not using tonight (and why)

| Skipped | Reason |
|---|---|
| Phaser/PixiJS / a game engine | Asset and scene overhead. R3F primitives are enough for the floor. |
| Database | JSONL per session is enough for now; every read/write already goes through the `EventStore` interface, so a database slots in later. |
| Auth | Login is a name only; real auth is v1. |
| Managed Agents | Headless Claude Code with the CEO's API key (or the local CLI login) covers the demo. The provider interface leaves room for more. |
| Ollama | A 4 GB laptop GPU can't run multiple agents with reliable tool calling. Possible v1 offline provider. |
