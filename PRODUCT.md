# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Primary, tonight:** one professor watching the founder drive a 2–3 minute live demo. They have to understand at a glance, possibly from across a room, that the AI built a company for *this* business, that real agents are doing real work right now, and that the founder stays in control. (Confirmed 2026-11-26.)
- **The person at the controls:** the solo founder (CEO), who logs in, brings an API key (or uses free demo agents), describes the business, attaches files, picks deliverables, approves the team, watches the floor, and answers updates (like, redo, talk to the agent).
- **Later:** real solo founders using it day to day. Denser control comes after the demo.

## Product Purpose
Corp City turns a business pitch into an AI company. A Chief of Staff (Orchestrator) agent picks the roles this specific business needs, hires agents, breaks the goal into tickets with dependencies, and the agents produce real artifacts (research, copy, pricing, a landing page, a launch report). A 3D floor shows the whole org (in its reporting hierarchy) working side by side, and every agent posts a short update about once a minute that the CEO can like or send back for a redo. Each session is one business idea with its own memory; a founder can run many. Success tonight: the professor sees the team picked with reasons, the work flowing between desks, one CEO rejection being acted on, and the finished website.

## Positioning
Unlike fixed-pipeline multi-agent demos (MetaGPT, ChatDev), the org is generated from the business with a stated reason per role. The CEO stays in the loop live (approve, message, reject), and every on-screen animation is driven by a real event from an agent process: nothing is simulated busyness. The CFO's spend ticker is the actual compute cost of each turn.

## Operating Context
- Presented live from a laptop, either on the laptop screen or mirrored to a projector. The resolution isn't known yet, so it must hold up at both 1366×768 and 1920×1080.
- Runs locally (`127.0.0.1`). The network may be unreliable, so no runtime dependency on external CDNs or fonts.
- Driven by the founder with mouse and keyboard while they talk. Key actions must be one click, with obvious targets.
- Sessions run either **live Claude agents billed to the founder's Anthropic API key** (held in server memory only, never on disk) or **free scripted demo agents** (no key). Replays of recorded runs are read-only and visibly labeled.

## Capabilities and Constraints
- Backend: REST under `/api`, a WebSocket event stream at `/ws` (29 event types, folded by the shared `applyEvent` reducer in `packages/shared`), and workspace files under `/runs/<runId>/…`. See `docs/06-api-and-events.md`.
- Phases: pitching → designing → awaiting_approval → hiring → working → wrapping_up → done.
- CEO commands: chat with the Chief of Staff or DM any agent, skip questions, approve the team (with removals/additions), request status, stop an agent, approve or request changes on an artifact, like or redo an update, add a fact to memory, pause or resume.
- Up to 4 photos and 4 documents per session (10 MB each). The demo has no video; the site uses the photos.
- Costs: "spent" on key sessions, "simulated" on demo sessions. Never unlabeled.
- Login is a name only for now (no authentication); sessions are grouped per name.

## Brand Commitments
- Name: **Corp City**. Headline: "Describe a business. Watch a company build it."
- Credit "inspired by claude-clan" in docs, not as UI branding. No code or art from it.

## Evidence on Hand
- Real artifacts come from runs (`runs/<id>/workspace`). Mock runs produce a candle shop called "Wick & Wonder".
- No testimonials, users, or metrics exist. None may be fabricated in the UI.

## Product Principles
1. Show, don't claim: every visual state maps to a real event.
2. The reason is the proof: role picks, reviews and rejections always show *why*.
3. The CEO is always one click from control.
4. Legible at a glance from across a room, then detailed on click.
5. Honest numbers: simulated costs labeled simulated, replays labeled as replays, the landing sample labeled as a sample.
