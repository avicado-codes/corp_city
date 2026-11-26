# 08 · Demo script: the candle seller

**Audience:** one professor. **Slot:** 2–3 minutes. **Goal:** they leave knowing that *the AI built a company for this specific business, did real work with real tools, and the founder stayed in control.*

## The scenario

**Pitch text** (pasted in one go; keep it in a sticky note):

> I make small-batch soy candles by hand at home: cedar, vanilla-chai and sea salt. I want to start selling online, mostly as gifts. I need a website, a price that actually makes me money, and a brand that looks the part. I'd like a launch plan for Instagram, a way to ship safely, and to know what the law says my labels need.

The **Candle shop** example card fills this in and ticks 8 deliverables: research, pricing, copy, website, brand, social, shipping, legal. On demo agents that's 8 hires; a live `lite` run caps hires at 4, so the Chief of Staff picks the most important.

**Files:** 3 photos you took yourself, or photos with a clear free license. Landscape, ≥1280 px wide, with the candle centred (zoompan crops the edges).

**Expected team (picked by the Orchestrator, not hard-coded):** Chief of Staff plus about 4 hires, e.g. Market Analyst, CFO, Copywriter, Web Developer (a live Haiku run also picked a Brand Designer).

> **No video in the demo (decided 2026-11-26)** to save credits. The landing page shows the CEO's photos directly. The Video Producer role and the ffmpeg recipe still exist for businesses that ask for a video.

**Expected artifacts:** `research.md`, `copy.md`, `pricing.csv` + `pricing.md`, `brand.md`, `social-posts.md`, `ops-plan.md`, `compliance.md`, `site/index.html` (with your photos), `launch-report.md`. Each shows up on Deliverables as a drawing of its content.

**Ticket graph and critical path** (see [04-domain-model.md](04-domain-model.md)):

```
T1 research ─▶ T4 pricing ─┐
T3 copy (review) ─┬────────┴─▶ T6 landing page ─▶ T7 launch report
                  └─▶ T5 video ── (file contract: page embeds promo.mp4)
T2 HR onboarding (parallel)
```

Target time per turn: around 30–60 s, using low effort and Haiku for the light roles. **Target: under 3:00 from "Approve team" to `report.published`.** Measure it during rehearsal (see the decision rule below).

## Pitch timeline (2:45)

| Time | Say | Do / on screen | Events behind it |
|---|---|---|---|
| 0:00 | "I'm a solo founder. I can't afford to hire. So I built myself a company." | Landing page, 3D sample team swaying | |
| 0:10 | "I log in, give it my API key, and describe my business." | Log in → New session: key checked ✓, **Candle shop** example (the likely team builds on the right), drop 3 photos → **Create session** | `run.created`, `memory.added` (context, deliverables), `upload.added` |
| 0:20 | "It's not a template. It's choosing roles *for my business*, and telling me why." | Team page: role cards stream in under "Reports to your Chief of Staff", each with its reason | `org.role_proposed` ×4–5, `org.proposal_ready` |
| 0:40 | "I approve my team." | **Approve and start work** → lands on the Floor | `org.approved`, `agent.hired` |
| 0:50 | "That's my company, in its actual hierarchy: me, my Chief of Staff, and the team. Orange means someone is working right now." | Point at the terraces, a tangerine pedestal, the reporting lines | `agent.status_changed`, `ticket.created` |
| 1:05 | "Every agent posts what it did in the last minute. Real tool calls: the analyst is searching competitors' prices." | Live updates feed; a bubble pops on the floor, a dot runs up to the manager | `agent.update` |
| 1:20 | "The copy's in, and I'm the CEO, so I get a say." | Click **Ask for changes** on the copywriter's update → their page opens with the redo box: *"Too generic. Lean into gifting."* → **Send** | `update.responded`, `artifact.reviewed` (by ceo), `memory.added` (feedback) |
| 1:35 | "It goes straight back to that agent, and it's remembered for everyone else." | Copywriter turns orange again; Memory page shows the feedback | `ticket.status_changed → in_progress` |
| 1:50 | "Two rules make this a company and not a chatbot. Nothing counts as done without a file someone reviewed. And every step has a cost, on my key." | Board (5 columns), Costs page | `artifact.submitted`, `ledger.entry` |
| 2:15 | "And here's my launch." | Chief of Staff's message + toast → **Read the launch report** → **Open the website** (with my photos and the new copy) | `report.published`, `chat.message` to ceo |
| 2:35 | "Four hires, one founder, a few minutes, and about ¢{X}. Each business is its own session with its own memory." | All sessions page | |
| 2:45 | "Thank you." | | |

**If the run is still going at 2:15:** "It's still finishing the website. Here's the session I ran an hour ago." Open it from **All sessions** (or a replay) and show the report. Then go back to the live tab.

## Live vs. replay: decision rule

Decide **after the final rehearsal** (the last full live run of the night):

| Rehearsal: Approve → report time | Plan on stage |
|---|---|
| **≤ 2:00** | Fully live, as in the timeline above. |
| **2:00–3:30** | **Warm start:** press Launch about 2 minutes before your slot starts ("I kicked this off just before I walked in"), then take over live from the CEO-rejection beat. |
| **> 3:30, or flaky Wi-Fi / rate limits** | Replay of the recorded run at ×1.5 with the "Replay" badge visible, and do the CEO rejection on the live tab. Say plainly: "This is a recording of a real run from tonight, sped up." |

Always keep two tabs: **Live** and **Replay (recorded)**.

## Pre-flight checklist (T-15 minutes)

- [ ] Laptop on charger, Do Not Disturb on, notifications off, screen resolution set for the projector
- [ ] `npm run dev:server` and `npm run dev:web` running; http://127.0.0.1:5180 loads
- [ ] API key checked on the New session page (or decide on free demo agents and say so)
- [ ] Logged in with a neutral name; an earlier finished session is listed under **All sessions** as a fallback
- [ ] 3 photos in a folder on the desktop (the Candle shop example card fills in the text)
- [ ] Browser zoom at 100%, sound muted, the floor fits the screen with no scrolling
- [ ] Phone hotspot ready as a Wi-Fi backup

## Likely professor questions

| Question | Answer |
|---|---|
| "Isn't this just prompting with extra steps?" | No. The runtime is deterministic code that owns state, dependencies, budgets and reviews. The LLM agents only *request* changes through typed tools, and a ticket can't be marked done without a reviewed artifact. |
| "How do the roles get chosen?" | The Chief of Staff agent reads the pitch and calls `propose_role` with a reason for each pick from a catalog of 14 roles, and it can invent custom roles. A different business gives a different org. Hover any card to see the reason. |
| "What stops agents looping or running up costs?" | A per-turn `--max-budget-usd` cap, plus agent, department and run caps enforced by the runtime; at most 3 concurrent turns; turn timeouts; and a 12-ticket limit for the plan. |
| "What if an agent makes something up?" | Artifact-as-proof plus review. The examples are the CEO rejection you just saw and the manager's acceptance-criteria check. Analysts cite their sources in `research.md`. |
| "Is the animation real?" | Every state on the floor comes from a real event from an agent process: a tool call, a ticket change, a submission. The minute updates are built from those same tool calls, so they cost nothing extra. The same event log powers replay. |
| "Does it remember?" | Each session has its own memory: the brief, deliverables, decisions, your feedback and approved results. Every agent reads it before each step, and agents can save to it. It's an event in the same log, so it's ready to move to a database. |
| "What's novel versus MetaGPT/ChatDev?" | Those run fixed software pipelines once. This designs the org from your business, keeps the CEO in the loop live, and treats cost as a real business constraint. |
| "Could it actually run a business?" | Today it's a launch team. Next: persistent companies across days, external actions behind CEO approval, and real integrations (Drive, GitHub, email drafts). |
