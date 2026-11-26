# 01 · Vision

## The problem

A solo founder has to be the whole company: researcher, marketer, accountant, developer, designer. Hiring is expensive and slow at the idea stage. AI chat tools help with one task at a time, but **you** remain the project manager. You write every prompt, carry context between chats and glue the results together.

## The idea

Corp City gives a solo founder an **AI company**, not an AI assistant.

1. **You describe the business** in plain language, attach photos or documents, and tick the deliverables you need.
2. **The Orchestrator designs an org** for *that* business. A candle shop gets a copywriter and a video producer. An ed-tech startup gets a curriculum lead and subject writers.
3. **Agents get hired, receive tickets, and work**, with real tools, in parallel, handing work to each other.
4. **You watch it happen** on a 3D floor laid out as your org chart, with every agent posting what it did about once a minute. Step in whenever you like: open an update, talk to that agent, ask for a redo, re-prioritize.
5. **It remembers.** Each business is a session with its own memory of your brief, decisions and feedback. Start a new session for the next idea.
6. **You get artifacts, not chat logs:** a landing page, a pricing sheet, research, copy, a launch report.

## Prior art, and what's different

| Project | What it does | Gap Corp City fills |
|---|---|---|
| **MetaGPT, ChatDev** | Role-played software "companies" (CEO, CTO, programmer) running a fixed pipeline once | Fixed roles, software only, runs once with no CEO in the loop. Corp City generates the org from the business and keeps you in the loop. |
| **CrewAI, agent frameworks** | Libraries for building multi-agent pipelines | Built for developers. No product, no live view, no business framing. |
| **claude-clan (Claude City)** | Isometric city over a codebase; Claude crews visibly build and review code | Code only. Corp City applies the live-view idea to a whole business, with an org tree, budget and departments. |
| **ChatGPT / Claude chat** | One assistant, one thread | You are the project manager. In Corp City, the Orchestrator is. |

**In one line:** an org generated from your business, with a real budget, a CEO in the loop, and a live floor you can step into. The gamified view is the control panel, not decoration.

## Core principles

1. **Artifact as proof.** A ticket isn't done until a file is submitted and reviewed. The floor only shows real events. No fake "working…" spinners.
2. **The CFO is real.** The ledger records the actual cost of every agent turn. Budgets are hard caps enforced by the runtime (`--max-budget-usd`), not role-play.
3. **Shallow hierarchy.** CEO → Orchestrator → department leads → individual contributors, at most three levels below the CEO. Managers break work down and review. They don't relay messages.
4. **The CEO is always in the loop.** You can message any agent at any time, reject any artifact, and approve the org before anyone is hired. Anything outward-facing (publishing, emailing, spending money) needs CEO approval. That's out of scope for the demo.
5. **Tickets over chatter.** Agents coordinate through structured tickets with dependencies and acceptance criteria, so every hand-off is traceable and visible.
6. **Event-sourced everything.** One append-only event log drives the live UI, reports, replay and audit.

## Who it's for

- **Now (demo):** a solo founder launching a small product, here a handmade-candle seller.
- **Next:** indie hackers, small agencies, students running side businesses.

## Roadmap after the demo

| Stage | Adds |
|---|---|
| v0 (tonight) | Landing → login → key + brief + files + deliverables → team approval → 3D floor with minute updates and redo → launch report; per-session memory; multiple sessions; CFO ledger; replay |
| v1 | Real authentication, a database behind `EventStore`, org templates (ed-tech, D2C, SaaS, events), Google Drive and GitHub tools, approval tiers for external actions, persistent companies spanning days ("work days", standups) |
| v2 | Android "CEO remote" app (approvals, push notifications, chat), HR performance reviews that tune agent prompts, marketplace of org templates |
| Spin-off | **AI School**: the same engine pointed at one student (principal, subject teachers, examiner, coach) with a shared learner model. Parked as a future solo project. |
