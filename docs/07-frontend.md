# 07 · Frontend

Vite + React 19 + TypeScript, Tailwind 4 tokens, Framer Motion, Zustand, React Router 7, and three.js through `@react-three/fiber` + `@react-three/drei` for the 3D floor. Source in `apps/web/src`. Visual system: [DESIGN.md](../DESIGN.md).

## The flow, one page per activity

Every distinct activity has its own URL, so the browser's back button, deep links from notifications and a second tab all work. Only small, in-place decisions stay on the page they belong to (approving a deliverable, the redo box under an update).

| Route | Page | What happens there |
|---|---|---|
| `/` | **Landing** | Explains the project: what it does, the four steps, how you stay in charge, keys and memory. The hero is the real 3D floor component with a labelled sample team. |
| `/login` | **Log in** | Name only (authentication is skipped for now). Stored in `localStorage` as `corp.user`; the handle goes to the server as the `x-corp-user` header so sessions are grouped per person. |
| `/sessions` | **Your sessions** | One row per business idea: name, phase, team size, tickets done, cost, "needs your key". **New session** button. |
| `/new` | **New session** | 1. Model API key: Anthropic, Gemini, OpenAI or OpenRouter, labelled as you type and, after **Check key**, with the models it will use (**Remember on this device** optional); or `claude -p` for headless Claude on the server machine (a shortcut button appears when the server allows it); or "use the free demo agents". 2. The business in plain words (+ optional short name; four **example businesses** fill it, the candle shop with full demo content). 3. Files: photos (JPG/PNG/WebP) and documents (PDF/TXT/MD/CSV/JSON), drag and drop, up to 8. 4. Deliverables to tick (from `DELIVERABLES` in `packages/shared/src/roles.ts`); tiles that match words in the brief are marked "In your brief". A sticky **Your likely team** panel on the right shows the roles those ticks imply (You → Ava → roles, department mix, hire cap per mode, budget) and one-click chips for needs spotted in the brief. **Create session** → `POST /api/runs {start:false}` → upload files → `POST /start` → `/s/:id/team`. |
| `/s/:id` | (redirect) | To **Team** before approval, **Floor** after. |
| `/s/:id/team` | **Team** | The brief (text, deliverables, files), then the hierarchy as tiers: You → Chief of Staff → proposed roles (and their reports), each with its reason. Roles stream in live while the Chief of Staff thinks. Remove or add roles, then **Approve N and start work** (sticky bar). The conversation with the Chief of Staff sits on the right for clarifying questions and **Skip questions**. After approval it shows the hired team. |
| `/s/:id/floor` | **Floor** | The 3D grid of the whole org working side by side, and the **Live updates** feed (filter by agent). Click anyone on the floor, or any update, to open that agent. "Looks good" and "Ask for changes" act on an update right in the feed. When the run is done, a card links to the report. |
| `/s/:id/agents/:agentId` | **Agent** | Header (status, activity, cost, manager, **Stop**). **Updates** timeline, newest first, each with **Looks good** / **Ask for changes**; `?update=<id>&redo=1` opens the redo box under that update. **Talk to {name}** (direct messages, **Ask for status**). Their tickets with current deliverables. Recent steps (tool calls). |
| `/s/:id/chief` | **Chief of Staff** | The main conversation, plus a **Milestones** column (the Chief of Staff's updates). Visiting marks notifications read. |
| `/s/:id/work` | **Deliverables** | A ribbon of every ticket (delivered / being made now / waiting), then a grid of tiles, one per latest file, each **drawn from its content** (price chart, margin bars, break-even jars, tagline poster, palette chips, social post fan, compliance checklist, FAQ bubbles, site thumbnail). Tickets with nothing submitted yet show a ghost tile. See DESIGN.md "Deliverables, drawn". |
| `/s/:id/work/:artifactId` | **Deliverable** | The same drawing at full size, then the full viewer (Markdown, CSV table, JSON, video, the website in an iframe), version tabs, **Approve** / **Request changes** with notes, **Talk to {author}**. |
| `/s/:id/board` | **Board** | Tickets in five columns (Up next · Waiting on others · In progress · In review · Done), with dependencies and revision count. |
| `/s/:id/memory` | **Memory** | Everything the session remembers, filterable by kind; **Add a fact** writes to memory directly (`memory.add`). |
| `/s/:id/costs` | **Costs** | Total, by department, by person, every turn. Demo sessions say "simulated"; key sessions say "billed to your key". |
| `/s/:id/report` | **Launch report** | The Chief of Staff's report, **Open the website**, **Start a new business**. Enabled once `report.published` arrives. |

Old `/c/:runId` links redirect to `/s/:runId`.

## Theme

Light, dark, or follow the system: the toggle in every header cycles them and the choice is kept in `localStorage` (`corp.theme`). `lib/theme.ts` owns it; `index.html` applies it before first paint. The 3D floor swaps to its own dark palette.

## Session shell

- **Sidebar** (232px; collapses to icons below 1100px): brand, session name and mode (live Claude agents / free demo agents / replay), the pages above with live counts (`2 live`, `3/5`, unread badge on Chief of Staff), then All sessions, New session, Log out.
- **Status bar** (sticky): phase steps Brief → Team → Work → Launch, "N working now", cost pill (simulated vs spent), connection state, **Pause/Resume**, and the **bell** (notifications from the team, each linking to the right page).
- **Key banner:** API keys are never written to disk, so after a server restart a live session shows "Your team is paused… enter your key to continue" (`PUT /api/runs/:id/key`). The scheduler holds that session until then.

## The 3D floor (`floor3d/`)

- `model.ts` turns run state into `FloorNode`s (You, the Chief of Staff, every agent) and lays them out as a **tidy tree**: each manager is centred over its reports. Rank sets both depth and height, so the org reads as **stepped clay terraces**: You at the back and highest, then the Chief of Staff, leads, then staff in front. Same-department reports sit together.
- `Floor3D.tsx` (lazy-loaded, its own chunk): matte clay pedestals on a studio grid (`drei/Grid`) with contact shadows; a clay figure at a small desk with a laptop on each pedestal; **thin rouge Bézier lines** from each report up to their manager.
- **States:** saffron status disc + glowing laptop + gentle bob = a turn is running right now; jade disc = delivered (all their tickets done); clay = idle or waiting.
- **Live updates in 3D:** when an agent posts an update, a dot travels up the reporting line to their manager and a ring pulses on their pedestal; the update's text pops above them for ~18s. The Chief of Staff's milestones pulse up to you but stay in the feed and toasts, to keep the top of the floor clear.
- **Nameplates** are DOM (`drei/Html`), so they use the real fonts and are clickable: name, title, and the live activity while working (or on hover). They mount one frame after the canvas: drei's `Html` loses labels created in the same tick as the canvas.
- Camera auto-frames the org (accounts for the oblique view, tallest pedestal and labels); drag to orbit within limits, scroll to zoom. `prefers-reduced-motion` stops the bob, pulses and travelling dots. The landing page uses the same component with a slow sway and no controls.
- No CDN assets: no drei `Text`, no HDR environment maps (lighting is two directional lights + a hemisphere light, `flat` tone mapping so the palette renders true).

## Live updates (what the CEO sees every minute)

- Server-side (`runtime/updates.ts`), each working agent collects its own steps (tool-call labels) and submissions. About once a minute (`UPDATE_INTERVAL_MS`, default 60s; demo agents every ~5s) the window is published as an `agent.update` with a one-line summary ("Searched “…”, read a web page and submitted Market research."). When a turn ends, a **final** update uses the agent's own closing sentence. No extra LLM calls, so updates cost nothing.
- The Chief of Staff posts milestone updates when a ticket is approved ("Leo finished T3 … That unblocks T4.").
- **Responding:** `update.respond {verdict: "liked"}` records the like in memory. `{verdict: "redo", text}` reopens finished or in-review work with the CEO's notes (and downstream work is refreshed after), or, if the agent is still mid-turn, redoes the ticket as soon as the current pass is submitted. Updates without a ticket become a direct message.

## Notifications

`store/runStore.ts` derives notes from events: Chief of Staff updates, any message addressed to the CEO, and "your team is ready for approval". They feed the bell, the Chief of Staff page and toasts. A toast is skipped when the page you're on already shows it (e.g. Ava's reply while you're on Team). Toasts carry a link button ("Read report", "Review team", "Open").

## State on the client

- One WebSocket per open session (`/ws`, `subscribe {runId, sinceSeq}`); events are batched per animation frame and folded with the shared `applyEvent` reducer inside an immer `produce`.
- `useRun` holds the run state, connection, toasts, notes and the read marker (`corp.read.<runId>` in `localStorage`).
- Commands go through `POST /api/runs/:id/command` (same dispatcher as the socket) so errors come back as toasts.

## Components (`apps/web/src`)

```
pages/      Landing, Account (Login, Sessions), NewSession
session/    SessionLayout (sidebar, status bar, bell, key banner), TeamPage, FloorPage,
            AgentPage, UpdateCard, WorkPages (Deliverables, Deliverable, Board), MorePages
            (Chief of Staff, Memory, Costs, Report)
floor3d/    model.ts (floor model + tidy-tree layout), Floor3D.tsx (R3F scene)
ui/         Avatar (code-drawn portraits), ArtifactContent (viewer), Brand, Composer,
            Markdown, Toasts, ThemeToggle, status.ts (labels for statuses and phases)
ui/visuals/ parse.ts (structure out of deliverables), Visuals.tsx (the drawings), meta.ts (icons)
store/      runStore.ts
lib/        api.ts (REST + x-corp-user header), user.ts (login + remembered key), theme.ts,
            format.ts, icons.tsx, dept.ts (department hues for WebGL, per theme)
theme/      tokens.css
```

## Checks

- `npm run typecheck` (shared, server, web).
- `npx tsx scripts/shoot.ts` with both dev servers up drives the whole flow in headless Chromium on free demo agents (landing → login → new session with files → team → floor → redo → board → Chief of Staff → done floor → deliverables → agent → memory → costs → report → sessions) and saves screenshots to `.impeccable/review/`. `SIZE=1920x1080` for the projector size, `ONLY=landing` for a quick look, `PHOTOS=<dir>` to attach files.
- `npx tsx scripts/console.ts <url> [shot.png]` prints browser console errors for one page.
