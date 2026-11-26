# 09 · Build plan (one night)

## Repo layout

```
corp_city/
  package.json                 # npm workspaces: apps/*, packages/*
  tsconfig.base.json
  .env.example                 # AGENT_PROVIDER, MAX_CONCURRENT, REVIEW_MODE, RUN_BUDGET_USD, REPLAY_SPEED
  docs/                        # these docs
  packages/shared/src/
    domain.ts  protocol.ts  reducer.ts  roles.ts  labels.ts
  apps/server/src/
    index.ts                   # Fastify bootstrap: REST, WS, static, MCP
    bus.ts                     # append events.jsonl, apply reducer, fan-out
    store.ts                   # in-memory runs; load from disk on boot
    routes/ (health, runs, uploads, events)
    ws/hub.ts                  # subscribe, commands → runtime
    mcp/companyTools.ts        # MCP server + per-agent auth + tool handlers
    runtime/
      orchestrator.ts          # phases: pitching → … → done
      scheduler.ts             # ready-ticket selection, concurrency, timeouts
      review.ts  messaging.ts  ledger.ts  prompts.ts  workspace.ts
    providers/
      types.ts  claudeCode.ts  streamTranslate.ts  mock.ts  replay.ts
    scenarios/ candle.ts  candle-assets/
  apps/web/src/                # see 07-frontend.md
  runs/                        # gitignored; one folder per run
```

## Milestones

Times are timeboxes. If a box runs over, take the cut on the right rather than running into the next box.

| # | Box | Deliverable | Done when | If late, cut |
|---|---|---|---|---|
| M0 | 0:30 | Scaffold: workspaces, shared types, Fastify + WS + Vite proxy | Browser shows "connected"; `/api/health` reports Claude and ffmpeg status | Nothing; this is required |
| M1 | 1:30 | **Backend core:** bus + JSONL + reducer, runs/uploads routes, MCP company tools, scheduler, **mock provider** with the candle scenario | `AGENT_PROVIDER=mock` drives a full run to `report.published`, visible as a raw event log in the browser | Simplify mock timings |
| M2 | 1:30 | **claude-code provider:** spawn, stream translate, MCP config, `--resume`, budgets, timeouts; Orchestrator pitch, org and plan turns | One real run of the **Orchestrator** alone (propose_role → tickets), then one real Copywriter ticket | `REVIEW_MODE=auto` everywhere |
| M3 | 2:00 | **Office UI:** rooms, desks, avatars, bubbles, tool pops, paper planes; right rail (Chat, Board, Trophies, Ledger) | Mock run looks good end to end | Meeting-room walks, sounds |
| M4 | 1:00 | **Launch screen + drawer + artifact viewer** (approve, request changes, DM, status) | CEO rejection → revision works on mock and live | "+ add role" picker |
| M5 | 1:00 | **Full live run #1** with fixes: video (ffmpeg), site, report | `promo.mp4` plays; `site/index.html` opens with the video | Video falls back to a simpler crossfade slideshow without captions |
| M6 | 1:00 | **Polish:** tokens, fonts, empty states, header pills, report page, reduced motion | Looks finished at 1366×768 and 1920×1080 | Report page becomes just the markdown |
| M7 | 0:45 | **Recording + rehearsal:** final live run (= replay file), 2 timed run-throughs of [08-demo-script.md](08-demo-script.md) | Decision rule applied; pre-flight checklist ready | |
| — | ~1:00 | Buffer | | |

**Total: about 10 hours.** Backend (M0–M2) comes first, as agreed. The web work (M3–M4) can start against the mock provider as soon as M1's event log is streaming.

## Restructure (2026-11-26, after the first frontend)

The CEO asked for a different product flow and look. Done:

| Area | Change |
|---|---|
| Flow | Landing page explaining the project → name-only login → **New session** (API key or free demo, brief, files, deliverables) → Team approval → 3D Floor → report. One route per activity. |
| Live view | The 2D office became a **3D floor** in the org's hierarchy (R3F), with per-agent **updates about once a minute** and like / redo / talk-to-agent on each update. |
| Keys | Sessions run on the CEO's API key from Anthropic, Gemini, OpenAI or OpenRouter (memory only, never on disk), on headless Claude via `claude -p`, or on free scripted demo agents. |
| Memory | Per-session memory (`memory.added`), injected into every prompt; `remember`/`recall` tools; Memory page. `EventStore` interface as the database seam. |
| Sessions | Many sessions per person (`owner`), each its own business idea. |
| Look | Dark night office → **light studio** palette (cobalt / tangerine / green on neutral), later **Ink & Rouge** (rouge / saffron / jade on warm paper) with a dark mode, see [DESIGN.md](../DESIGN.md). |
| Checks | `npm run e2e -- --redo` (mock, ~46 s, 12 updates, 12 memory entries) and `scripts/shoot.ts` screenshots at 1366×768 and 1920×1080. |

The milestone table above is the original plan, kept for the record.

## Scope

| Must (demo fails without it) | Should | Could | Won't (tonight) |
|---|---|---|---|
| Live role picking with reasons · approve team · tickets with dependencies · live office with tool pops · agent drawer with live transcript · CEO chat with the Orchestrator · CEO request changes → revision · artifacts: copy, pricing, video, site · CFO ledger · replay fallback | Agent DMs · instant status card · budget warnings · launch report page · Pro usage pill | Meeting-room walks · sounds · "+ add role" · light theme | Real auth · database (behind `EventStore`) · Android · external actions (email, publish) · Ollama |

## Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| A live run is too slow for the slot | High | High | Low effort and Haiku for light roles; short tickets; file-contract parallelism; decision rule in 08 (warm start or replay) |
| Pro usage runs out during development | Medium | High | Build against `mock`. At most about 5 live end-to-end runs tonight. Use `REVIEW_MODE=auto` while debugging. Watch the `usage.rate_limit` pill. |
| A headless flag behaves differently than expected (`--allowedTools` for MCP, `--setting-sources`) | Medium | Medium | M2 starts with tiny single-agent experiments before wiring the scheduler |
| The MCP connection fails inside headless Claude Code | Medium | High | Test one tool in M2 first. Fallback: the agent writes `submission.json` in its cwd and the runtime picks it up when the turn ends. |
| ffmpeg filter errors (fonts for drawtext, zoompan) | Medium | Medium | Pre-test a known-good command and put it in the Video Producer's prompt as a template. Fallback: plain crossfade without text. |
| The model writes a weak or broken landing page | Low | Medium | Strict prompt: single file, inline CSS, given sections. The Orchestrator reviews it, and the CEO can request changes. |
| Wi-Fi at the venue | Medium | High | Phone hotspot; replay tab; fonts bundled locally |
| The agent sandbox misbehaves | Low | Medium | `dontAsk` with whitelisted tools; Bash limited to `ffmpeg`; cwd per agent; MCP on localhost with tokens |

## Credit-efficient testing (decided 2026-11-26)

| Mode | How | Cost |
|---|---|---|
| **Mock** (default) | `AGENT_PROVIDER=mock`: the real runtime, scheduler and tools, with scripted agents | 0 |
| **Live proposal check** | `npm run e2e -- --provider claude-code --until proposal`: one Orchestrator turn, stops before hiring | ≈ $0.003 API-eq |
| **Live lite run** | `LIVE_PROFILE=lite` (default): Haiku everywhere, low effort, auto reviews, max 4 hires, 2 concurrent, fresh session per ticket | ~7–8 Haiku turns |
| **Demo recording** | `LIVE_PROFILE=demo`: Sonnet for the Chief of Staff and Web Developer only, agent reviews by leads | Run once, then replay |

## Usage budget for the night (Pro plan)

| Activity | Live runs | Notes |
|---|---|---|
| M2 single-agent experiments | ~10 tiny turns | Haiku, effort low |
| M5 full runs | 2–3 | Fix between runs on mock |
| M7 final recording | 1 | This becomes the replay file |
| On stage | 1 | Plus replay as a backup |

The smoke test (one Haiku turn) cost $0.0024 API-equivalent, with about 11.5k tokens of prompt overhead per turn. Trimming built-in tools with `--tools` reduces that overhead.

## Before starting M0

1. `sudo apt install ffmpeg`
2. Pick the 3 candle photos.
3. Agree on the company name style (or let the Orchestrator choose: it's more impressive live).
