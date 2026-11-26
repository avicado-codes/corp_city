# 05 · Agent runtime

How the Orchestrator picks roles and assigns work, how agents run as headless Claude Code processes, and how the CEO talks to them.

## 1. The Orchestrator

The Orchestrator ("Chief of Staff") has two halves:

| Half | What it is | Does |
|---|---|---|
| **Runtime** (deterministic code) | `apps/server/src/runtime/*` | Owns state, scheduling, dependency checks, budgets, message routing. Never improvises. |
| **Orchestrator agent** (LLM) | A Claude Code session with the `orchestrator` role | Understands the business, picks roles, plans tickets, reviews final work, answers the CEO. |

### 1.1 Picking roles while the CEO explains the business

The brief from the New session page (text, deliverables, attached files) is the first CEO message; after that the Team page has a chat with the Orchestrator. **Each CEO message triggers an Orchestrator turn**. Ticked deliverables steer which roles it proposes (each deliverable lists the roles it implies in `DELIVERABLES`), and with deliverables given it usually skips clarifying questions. In that turn it can call `propose_role` / `withdraw_role`, so **the org chart builds live while the CEO is still explaining.**

```
CEO: "I make handmade soy candles at home and want to start selling online."
  → Orchestrator turn
     propose_role(market_analyst, "need price benchmarks for handmade candles")
     propose_role(copywriter, …)  propose_role(cfo, …)
     reply: "Who's your customer: gifting or self-care? And do you have photos?"
CEO: "Mostly gifting. Here are 3 photos. I want a website and a promo video."
  → Orchestrator turn
     propose_role(video_producer, "CEO wants a promo video from 3 photos")
     propose_role(web_developer, "landing page")
     propose_role(marketing_lead, "owns copy + video quality")
     propose_role(hr, "onboarding packets for the team")
     finalize_org(companyName: "Wick & Wonder", charter: "…")
     reply: "Here's your team of 7. Approve and I'll get them started."
```

- Each `propose_role` call emits `org.role_proposed`, and the card animates into the org chart.
- `finalize_org` writes `wiki/company.md` (mission, customer, brand voice, 1-week goals) and emits `org.proposal_ready`. The phase becomes `awaiting_approval`.
- **Limits:** at most 2 clarifying-question rounds (the CEO can always click "Skip questions"), at most 9 agents, hierarchy at most 3 levels below the CEO.
- The CEO can remove or add roles in the proposal UI before approving. Edits are passed back as `org.approve { removeRoles, addRoles }`.

### 1.2 Hiring

On `org.approve`, the runtime creates one `Agent` per approved role (`agent.hired`). It gives each a name, a workspace folder and an MCP config. The Orchestrator is `agt_orchestrator`, `reportsTo: null`. Leads report to the Orchestrator, and individual contributors report to their department lead, or to the Orchestrator if the department has no lead.

### 1.3 Planning (assigning jobs)

Next is one Orchestrator turn: *"Plan the work to reach the 1-week goals. Create tickets for your team."* It calls `create_ticket` for each piece of work, giving the owner, acceptance criteria and `dependsOn` (ticket IDs returned by earlier calls). The runtime checks that the owner exists, there are no dependency cycles, and there are at most 12 tickets. The scheduler then takes over.

### 1.4 Final review and launch report

When every non-Orchestrator ticket is `done`, the runtime gives the Orchestrator its own ticket (T7): review all artifacts and write `launch-report.md`. That covers what was produced, links, cost by department, open risks and suggested next tickets. It ends with `report.published`, and the phase becomes `done`.

## 2. Role catalog

Defined in `packages/shared/src/roles.ts`. The Orchestrator chooses from these and can define a **custom role**, which defaults to `haiku`, Markdown deliverables and no built-in tools.

| id | Title | Dept | Model / effort | Built-in tools | Typical deliverables |
|---|---|---|---|---|---|
| `orchestrator` | Chief of Staff | exec | sonnet / medium | none | wiki/company.md, launch-report.md |
| `cfo` | CFO | finance | haiku / low | none | pricing.csv, pricing.md, budget notes |
| `hr` | Head of People | people | haiku / low | none | wiki/team.md (onboarding packets) |
| `market_analyst` | Market Analyst | research | haiku / low | WebSearch, WebFetch | research.md |
| `marketing_lead` | Marketing Lead | marketing | sonnet / low | Read | reviews, marketing-plan.md |
| `copywriter` | Copywriter | marketing | sonnet / low | none | copy.md, captions.json |
| `video_producer` | Video Producer | marketing | sonnet / medium | Bash(ffmpeg:\*), Read, Write | promo.mp4 |
| `social_media` | Social Media Manager | marketing | haiku / low | none | social-posts.md |
| `designer` | Brand Designer | marketing | sonnet / low | Write | brand.md (palette, fonts, logo SVG) |
| `web_developer` | Web Developer | engineering | sonnet / medium | Read, Write, Edit | site/index.html |
| `product_manager` | Product Manager | engineering | haiku / low | none | product-brief.md |
| `ops_manager` | Operations Manager | ops | haiku / low | WebSearch | ops-plan.md (suppliers, shipping) |
| `support` | Customer Support Lead | ops | haiku / low | none | faq.md, policies.md |
| `legal` | Compliance Advisor | ops | haiku / low | WebSearch | compliance.md (labelling, safety notes) |

**Candle demo team (7):** orchestrator, market_analyst, hr, cfo, marketing_lead, copywriter, video_producer, web_developer. That's the Orchestrator plus 7 hires.

## 3. Company tools (MCP)

Served by the main server at `POST /mcp` (Streamable HTTP). The calling agent is identified by the bearer token in its MCP config, not by tool arguments. In Claude Code, the tools appear as `mcp__company__<name>`.

| Tool | Who | Input | Effect (events) |
|---|---|---|---|
| `get_ticket` | all | `{ ticketId? }`, defaults to the current ticket | Returns ticket, acceptance criteria, dependency artifact paths and summaries |
| `read_wiki` | all | `{ page: "company" \| "team" }` | Returns the wiki page |
| `update_status` | all | `{ activity: string }`, 80 chars max | `agent.status_changed` (live speech bubble) |
| `submit_artifact` | all | `{ ticketId, kind, title, summary, content? , path? }`: `content` for text kinds, `path` (inside cwd) for video/site | Copies to `artifacts/` or `site/`. `artifact.submitted`, then the ticket goes `in_review` |
| `ask_manager` | all | `{ question }` | `chat.message` (kind `question`) to `reportsTo`; the ticket waits for the answer |
| `create_ticket` | orchestrator, leads | `{ title, description, acceptanceCriteria[], ownerId, dependsOn[], priority }` | `ticket.created` (leads may only assign within their department) |
| `review_artifact` | reviewers | `{ artifactId, verdict, notes }` | `artifact.reviewed`, then the ticket goes `done` or `changes_requested` |
| `propose_role` | orchestrator | `{ roleId \| custom, reason, reportsTo }` | `org.role_proposed` |
| `withdraw_role` | orchestrator | `{ roleId, reason }` | `org.role_withdrawn` |
| `finalize_org` | orchestrator | `{ companyName, charterMarkdown }` | writes wiki/company.md, `org.proposal_ready` |
| `assign_ticket` | orchestrator | `{ ticketId, ownerId }` | `ticket.assigned` |
| `cancel_ticket` | orchestrator | `{ ticketId, reason }` | `ticket.status_changed → cancelled` |
| `get_company_status` | orchestrator | `{}` | Compact snapshot: agents, tickets, spend |
| `remember` | all | `{ kind, text }` | `memory.added`: a durable fact for the whole session (a decision, a number, a constraint) |
| `recall` | all | `{ query? }` | Returns matching memory entries (all of them when no query) |

Every tool call is checked: is this agent allowed to use the tool, on this ticket, within its budget? A denied call returns a clear error string to the model.

## 4. Running an agent turn

### 4.0 Which engine runs the session: the key decides

| What the CEO pastes on New session | Engine (`run.provider`) | Billing (`run.billing`) |
|---|---|---|
| nothing (free demo agents) | `mock` | `demo` |
| `claude -p` | `claude-code`: headless Claude Code on the server machine, its own Claude login (§4.1–4.4). Allowed when `LOCAL_CLAUDE=1` or the server listens on loopback. | `local` (costs shown are API-equivalent) |
| an Anthropic key (`sk-ant-…`) | `api`, vendor `anthropic` (official SDK) | `api_key` |
| a Gemini key (`AIza…` or `AQ.…`) | `api`, vendor `gemini` (REST `generateContent`) | `api_key` |
| an OpenAI key (`sk-…`) | `api`, vendor `openai` (Chat Completions) | `api_key` |
| an OpenRouter key (`sk-or-…`) | `api`, vendor `openrouter` (any model behind it) | `api_key` |

`POST /api/keys/check` detects the vendor (`detectKey` in `packages/shared/src/vendors.ts`), checks the key against that vendor, and picks a **fast** and a **strong** model from the key's own model list (env overrides in `.env.example`). `run.llm = { vendor, fast, strong }` is stored in the session; the key never is.

### 4.5 The `api` provider (`providers/api.ts`, `providers/llm/`)

Each turn is a short tool loop over the company tools, called directly (no MCP, no harness):

- **No harness overhead.** Claude Code sends its own system prompt and built-in tool definitions on every turn; the api provider sends only ours.
- **One shared, cacheable prefix per session.** Every agent gets the *same* tool list (`apiTools()`, permissions enforced in `callTool`) and the system prompt is split into `shared` (rules + charter, identical for every agent) and `own` (identity, mandate, role specifics). Order: tools → shared → own → turn prompt → memory last. Anthropic gets an explicit cache breakpoint after `shared` plus automatic caching of the growing turn; Gemini and OpenAI cache long repeated prefixes implicitly. Caches are per key, so this works within one user's session, across all of its agents.
- **Fewer round trips.** The ticket, its inputs (structured `data` or a digest of each file) and memory are in the prompt, so `get_ticket`, `read_wiki` and `update_status` are dropped. Status lines come from tool calls.
- **Model per role.** `fast` by default; `strong` only for the Chief of Staff and the Web Developer in `LIVE_PROFILE=demo`. Low effort / small thinking budgets for fast-model turns.
- **Caps.** Steps per turn (6; 10 pitch; 14 plan), output tokens (2–6K; 14K for the website), and the per-turn and session budgets. Costs are estimated from each call's usage at list prices (`llm/pricing.ts`, cached tokens at their discounted rate); OpenRouter reports its own cost.
- **Revisions are stateless.** The revision prompt carries the feedback and the previous version, instead of resuming a whole conversation.
- **Limits.** No web access on api runs (agents say when figures are estimates), no video (needs ffmpeg through Claude Code), PDFs uploads can't be read (`read_upload` reads text documents).

### 4.6 Reviews

`REVIEW_MODE=auto` (both live profiles of the api engine, `lite` for claude-code): free file checks first (`runtime/review.ts`: missing, empty, too short, no `<body>`), then **one** structured call to the fast model on a ticket's first version: `{"verdict","notes"}` against the acceptance criteria. Revisions are approved once they pass the file checks, so a picky judge can't loop. On `claude-code` the judge is a tool-less `claude -p --model haiku` turn. The cost is booked to the Chief of Staff.

### 4.1–4.4 The `claude-code` provider

### 4.1 Command

```bash
claude -p "<turn prompt>" \
  --output-format stream-json --verbose --include-partial-messages \
  --model <role.model> --effort <role.effort> \
  --append-system-prompt "<base prompt + role prompt>" \
  --tools "<role.builtinTools joined by ,>"   # "" if none
  --allowedTools "<role.builtinTools> mcp__company" \
  --permission-mode dontAsk \
  --mcp-config runs/<runId>/mcp/<agentId>.json --strict-mcp-config \
  --setting-sources project --disable-slash-commands \
  --max-budget-usd <per-turn cap> \
  [--resume <sessionId>] \
  [--add-dir runs/<runId>/workspace/uploads]   # when the session has uploads (+ Read)
```

- `--tools` takes bare tool names (`Bash,Read,Write`) and decides what the model can see. `--allowedTools` holds the narrower patterns (`Bash(ffmpeg:*)`) that are pre-approved. With `dontAsk`, anything else is denied, so the Video Producer can see Bash but only `ffmpeg` actually runs.
- `cwd` = `runs/<runId>/workspace/agents/<agentId>/`.
- `mcp/<agentId>.json`:
  ```json
  { "mcpServers": { "company": {
      "type": "http",
      "url": "http://127.0.0.1:8787/mcp",
      "headers": { "Authorization": "Bearer <agent token>" } } } }
  ```
- **Whose account:** if the session has an API key, the child process gets `ANTHROPIC_API_KEY=<key>` in its environment (never on the command line, never logged; error output is scrubbed). Without a key, the CLI's own login is used.
- **Verified in the smoke test (2026-11-26):** stream-json works on the Pro login (`apiKeySource: "none"`), `haiku` resolves to `claude-haiku-5-5`, and the final `result` message has `total_cost_usd`, `duration_ms`, `num_turns`, `session_id` and `permission_denials`. A `rate_limit_event` reports the 5-hour window status.
- The smoke test also showed the user's global hooks running in a headless session. That's why `--setting-sources project` is required: it keeps the user's personal config out of agent sessions.
- To verify at build time: whether `--allowedTools mcp__company` (server-wide) pre-approves all company tools, or whether each tool has to be listed by name.

### 4.2 Reading the stream

stdout is one JSON object per line, translated like this:

| stream-json message | → AgentEvent | → domain event |
|---|---|---|
| `{type:"system", subtype:"init", session_id, model}` | `session` | stores `agent.sessionId`; `agent.turn_started` |
| `{type:"system", subtype:"hook_*"}` | ignored | |
| `{type:"stream_event", event:{type:"content_block_delta", delta:{type:"text_delta"}}}` | `thought` (ignored by the runtime since 2026-11-27: nothing showed it and it was most of the log) | `agent.thought` (speech bubble) |
| `{type:"assistant", message.content[]: {type:"tool_use", id, name, input}}` | `tool_started` | `agent.tool_started` (tool icon pops) |
| `{type:"user", message.content[]: {type:"tool_result", tool_use_id, is_error}}` | `tool_completed` | `agent.tool_completed` |
| `{type:"rate_limit_event", rate_limit_info}` | `rate_limit` | `usage.rate_limit` (Pro meter) |
| `{type:"result", subtype, is_error, result, total_cost_usd, duration_ms, num_turns}` | `turn_completed` | `agent.turn_completed` + `ledger.entry` |

Company-tool calls appear twice: as `tool_use` named `mcp__company__submit_artifact` in the stream (for the animation), and as the real MCP request to our server (for the state change). Only the MCP request changes state.

### 4.3 Prompts

**Base system prompt** (appended to every agent, abridged):

```
You are {name}, the {title} at {companyName}, a company run by a solo founder (the CEO).
You report to {managerName}. Your mandate: {mandate}
How you work:
- You work on exactly one ticket per turn. Read it with get_ticket.
- Your work is only real once you call submit_artifact. Never claim you did something you didn't submit.
- Call update_status with a short present-tense line when you start a new step ("Comparing Etsy prices…").
- If you're truly blocked, call ask_manager once instead of guessing.
- Be concise and finish quickly: this company moves fast. Aim to finish in a few minutes.
Company charter: read_wiki("company").
Session memory (most relevant entries: brief, deliverables, CEO feedback, decisions, results):
- [context] I make small-batch soy candles…
- [feedback] CEO on Launch copy v1: "Too generic. Lean into gifting."
Respect the CEO's context and feedback above. Save decisions others need with remember.
```

**Ticket turn prompt:**

```
Ticket {id}: {title}
{description}
Acceptance criteria:
- …
Inputs from teammates: {dependency artifact titles + workspace paths + one-line summaries}
{if revision} Reviewer feedback to address: {notes}
Do the work, then submit_artifact for ticket {id}.
```

**Role prompts** add domain specifics. Examples:
- **video_producer:** "Use ffmpeg to make a 15-second 1280×720 MP4 from the photos in ../../uploads. Use slow zoom-and-pan (zoompan), crossfades (xfade) and the captions from captions.json via drawtext. Write promo.mp4 in your cwd and submit it with path. (Only `ffmpeg` commands are permitted. submit_artifact itself checks that the file exists and isn't empty.)"
- **web_developer:** "Build one self-contained index.html (inline CSS, no external JS) using copy.md and pricing.md. Embed the video as `<video src="../artifacts/promo.mp4" autoplay muted loop playsinline>`, which will exist even if it isn't there yet. Submit with kind 'site'."
- **cfo:** "Produce pricing.csv (columns: item, unit_cost, price, margin_pct) and pricing.md with a one-paragraph rationale based on research.md."

## 4.4 Live profiles

| `LIVE_PROFILE` | Models | Reviews | Hires | Concurrency |
|---|---|---|---|---|
| `lite` (default) | claude-code: Haiku everywhere, effort low · api: the key's fast model | runtime auto-check (§4.6) | claude-code ≤ 4 · api ≤ 6 | 2 · 3 |
| `demo` | strong model for orchestrator + web_developer, fast otherwise | claude-code: department leads · api: auto-check | claude-code ≤ 5 · api ≤ 8 | 3 |

Resume policy: pitch, plan and message turns resume the agent's session. Ticket turns start fresh (cheaper) except nudges and revisions. Review turns always start fresh.

**Safety net:** if a pitch turn proposes roles, asks no question and forgets `finalize_org`, the runtime queues one forced-finalize turn. (This happened on the first live Haiku test.)

## 5. Scheduler

Event-driven. It re-evaluates whenever a ticket, agent or ledger event lands.

```
ready = tickets where status == "todo"
        and every dependsOn is done
        and owner.status == "idle"
        and budgets allow
order by priority, then createdAt
start up to (MAX_CONCURRENT = 3) − running turns
```

- **Turn timeout:** 180 s (video and web: 240 s). On timeout, kill the process and retry once with `--resume`. If it fails again, the agent goes to `error` and the ticket to `todo` with a note.
- **No submission:** if a ticket turn ends without `submit_artifact`, resume once with "You haven't submitted. Submit what you have now." If there's still nothing, the ticket goes to `blocked`.
- **Interrupt:** the CEO "Stop" button sends SIGINT to the process. The ticket goes back to `todo`.
- **Needs key:** a key session whose key isn't in memory (after a restart) is skipped until the CEO re-enters it.
- **Live updates:** each `tool_started` is noted in the agent's digest; the run's update clock posts `agent.update` once the window is older than `UPDATE_INTERVAL_MS` (60 s; demo agents ~2 s ÷ `MOCK_SPEED`), and every ticket, plan or review turn ends with a final update carrying the agent's closing line.

## 6. Review loop

- **Who reviews:** `ticket.reviewerId`, the owner's manager. In the candle demo, the Marketing Lead reviews copy and video, and the Orchestrator reviews research, pricing and the site.
- **How:** a short turn on the reviewer's session (`--resume`), with the artifact content (text) or metadata (video duration and size, site screenshot is out of scope) and the acceptance criteria. The reviewer must call `review_artifact`.
- **Speed setting:** `REVIEW_MODE=agent|auto`. In `auto`, the runtime approves after basic checks (file exists, not empty, criteria mentioned) to save usage during development. The demo uses `agent` for marketing and `auto` for the rest.
- **The CEO overrides everything:** a CEO rejection in the UI is just `artifact.reviewed` with `by: "ceo"`, followed by a revision turn and downstream invalidation (see [04-domain-model.md](04-domain-model.md)).

## 7. Talking to the company (CEO messaging)

| CEO action | Routing |
|---|---|
| **Chat with the Orchestrator** (default thread) | Resume the Orchestrator session with the message and a `get_company_status` snapshot. It can reply, create, cancel or assign tickets, or answer questions. Replies are `chat.message` from `agt_orchestrator`. |
| **DM an agent** (agent page → Talk to {name}) | If the agent is idle: a new `--resume` turn, phase `messaging`. If it's busy: queued and delivered as the next turn (the UI shows "queued · will reply after current step"). |
| **Request status** (button) | An **instant** card generated by the runtime from the event log (current ticket, last tool, elapsed time, spend), with no LLM involved. Plus an optional short LLM reply in the agent's own voice if it's idle. |
| **Answer a question** (`ask_manager`) | Non-blocking: the asker continues with its best judgment. The question shows in chat, and a manager agent answers on its next turn. |
| **Reject or approve an artifact** | See §6. |
| **Answer a live update** | **Looks good** saves a feedback memory. **Ask for changes** with notes → `respondToUpdate()`: a ticket in review or done gets a CEO `changes_requested` (revision turn, downstream refresh); a ticket still in progress is redone with the notes as soon as the current pass is submitted; an update without a ticket becomes a DM. |
| **Add a fact to memory** | `memory.add` from the Memory page. Every later prompt sees it. |
| **Stop an agent** | Kills the turn and puts the ticket back to `todo`. The agent is paused until the CEO messages it. |

## 8. Other providers

**`mock`:** `scenarios/candle.ts` is a timeline of `AgentEvent`s per ticket (thoughts, tool calls, delays) plus pre-made artifacts in `scenarios/candle-assets/` (copy.md, pricing.csv, a sample promo.mp4, index.html). It goes through the same runtime, scheduler and MCP code paths, calling the company tools internally, so everything except the LLM is exercised. It's fast to iterate on and costs nothing.

**`replay`:** reads a recorded `runs/<id>/events.jsonl` and re-emits the events with their original gaps, multiplied by `REPLAY_SPEED` (default 1). It skips the runtime entirely and sends events straight to the bus, so it's the most reliable option on stage. The UI shows a small "Replay" badge.
