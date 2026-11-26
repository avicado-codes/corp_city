# Corp City: design docs

> **Describe a business. Watch a company build it.**

Corp City is a website for solo founders. You (the **CEO**) log in, bring a model API key from Anthropic, Gemini, OpenAI or OpenRouter (or use free demo agents), describe your business, attach files and tick the **deliverables** you need. A **Chief of Staff** agent proposes the roles the business needs (CFO, copywriter, web developer, …), each with a reason, and you approve the team. It then breaks the goal into **tickets** with dependencies and assigns them. The agents do real work with real tools and hand back **artifacts**: documents, spreadsheets, a website.

While they work, a **3D floor** shows the whole org in its reporting hierarchy, and every agent posts a short **update** about once a minute. If you don't like an update, click it to talk to that agent directly or ask for a redo. When everything is approved, the Chief of Staff reports back with a launch report. Each **session** (one business idea) has its own **memory**; you can run as many sessions as you like.

The first demo business is a **small handmade-candle seller**: market research, pricing, copy and a landing page that uses the founder's photos.

## Reading order

| # | Doc | Read it for |
|---|---|---|
| 1 | [01-vision.md](01-vision.md) | Why this exists, what's new, principles |
| 2 | [02-architecture.md](02-architecture.md) | How the system fits together |
| 3 | [03-tech-stack.md](03-tech-stack.md) | What we build with, and why |
| 4 | [04-domain-model.md](04-domain-model.md) | Entities, state machines, ledger |
| 5 | [05-agent-runtime.md](05-agent-runtime.md) | Orchestrator, role catalog, headless Claude Code, tools |
| 6 | [06-api-and-events.md](06-api-and-events.md) | REST, WebSocket, every event type |
| 7 | [07-frontend.md](07-frontend.md) | Pages and routes, the 3D floor, live updates |
| 8 | [08-demo-script.md](08-demo-script.md) | The candle demo and the 2–3 min pitch |
| 9 | [09-build-plan.md](09-build-plan.md) | Tonight's timeline, cut list, risks |

## Glossary

| Term | Meaning |
|---|---|
| **CEO** | The human user. Gives the pitch, approves the org, reviews work, messages anyone. |
| **Orchestrator** | The "Chief of Staff" agent. Designs the org, hires, plans tickets, reviews final output, answers the CEO. It's the root of the agent tree and always present. |
| **Role** | A job template from the role catalog (e.g. `copywriter`): mandate, tools, default model, budget. |
| **Agent** | A hired instance of a role inside one company run, with its own Claude session, workspace, status and costs. |
| **Department** | A group of roles (Marketing, Finance, Engineering, …). Its colour marks the role's card, pedestal and figure. |
| **Ticket** | One unit of work: owner, acceptance criteria, dependencies, status, artifacts. |
| **Artifact** | The proof-of-work file an agent submits: Markdown, CSV/JSON, MP4, HTML site. |
| **Session / Run** | One business idea from brief to launch report, stored in `runs/<runId>/`. The UI says "session"; the code says "run". Owned by the logged-in name. |
| **Deliverable** | Something the CEO asks for on the New session page (market research, pricing, website, …). Drives which roles are proposed. |
| **Update** | An agent's roughly-once-a-minute summary of what it just did (`agent.update`). The CEO can like it or ask for a redo. |
| **Memory** | The session's durable facts (brief, deliverables, decisions, CEO feedback, approved results), injected into every agent prompt (`memory.added`). |
| **Event** | An append-only fact (`ticket.created`, `agent.tool_started`, …). The UI, reports and replay are all built from the event log. |
| **Provider** | What actually runs agent turns: `api` (the server calls the vendor of the CEO's key directly), `claude-code` (headless `claude -p` on the server machine, chosen by typing `claude -p` as the key), `mock` (free scripted demo agents) or `replay` (a recorded run). |
| **Ledger** | The record of what every agent turn cost (spent on key sessions, simulated on demo sessions). |

## Credits

The idea of a live, gamified view of AI agents is inspired by [claude-clan / Claude City](https://github.com/mittal-parth/claude-clan) by mittal-parth. Corp City is an independent build. No code is reused.
