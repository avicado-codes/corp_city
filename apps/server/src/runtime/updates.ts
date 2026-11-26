// Live updates: roughly once a minute, each working agent posts what it did in that window.
// Built from the agent's own tool calls and submissions: no extra LLM calls, so no extra cost.
import { ORCHESTRATOR_ID } from "@corp/shared";
import { config } from "../config.ts";
import { newId, nowIso } from "../ids.ts";
import type { RunHandle } from "../runHandle.ts";

const NOISE = /^(Reading the ticket|Checking company memory|Reading the company wiki|Checking on the team)$/;

function windowFor(h: RunHandle, agentId: string) {
  let w = h.digest.get(agentId);
  if (!w) {
    w = { since: Date.now(), sinceTs: nowIso(), steps: [], artifacts: [], ticketId: h.state.agents[agentId]?.currentTicketId ?? null };
    h.digest.set(agentId, w);
  }
  return w;
}

export function noteStep(h: RunHandle, agentId: string, step: string) {
  const s = step.trim();
  if (!s || NOISE.test(s)) return;
  const w = windowFor(h, agentId);
  if (w.steps[w.steps.length - 1] !== s) w.steps.push(s);
  if (w.steps.length > 12) w.steps.shift();
}

export function noteArtifact(h: RunHandle, agentId: string, artifactId: string) {
  windowFor(h, agentId).artifacts.push(artifactId);
}

export function intervalMs(h: RunHandle) {
  return h.state.run?.provider === "mock" ? config.mockUpdateIntervalMs / Math.max(0.1, config.mockSpeed) : config.updateIntervalMs;
}

const PAST: [RegExp, string][] = [
  [/^Searching\b/, "searched"],
  [/^Reading\b/, "read"],
  [/^Writing\b/, "wrote"],
  [/^Editing\b/, "edited"],
  [/^Submitting\b/, "submitted"],
  [/^Checking\b/, "checked"],
  [/^Saving\b/, "saved"],
  [/^Running\b/, "ran"],
  [/^Rendering\b/, "rendered"],
  [/^Building\b/, "built"],
  [/^Drafting\b/, "drafted"],
  [/^Asking\b/, "asked"],
  [/^Creating\b/, "created"],
  [/^Reviewing\b/, "reviewed"],
  [/^Comparing\b/, "compared"],
  [/^Writing\b/, "wrote"],
  [/^Revising\b/, "revised"],
  [/^Pricing\b/, "priced"],
  [/^Planning\b/, "planned"],
];

/** "Searching “x”" → "searched “x”". Labels we don't know stay as they are, lower-cased. */
function past(step: string) {
  for (const [re, word] of PAST) if (re.test(step)) return step.replace(re, word);
  return step.charAt(0).toLowerCase() + step.slice(1);
}

function summarize(steps: string[]): string {
  if (!steps.length) return "Kept working.";
  // "submitted A", "submitted B" → "submitted A", "B": say each verb once in a row.
  let prev = "";
  const last = steps.slice(-3).map(past).map((st) => {
    const [verb, ...rest] = st.split(" ");
    const out = verb === prev && rest.length ? rest.join(" ") : st;
    prev = verb;
    return out;
  });
  const body = last.length > 1 ? `${last.slice(0, -1).join(", ")} and ${last[last.length - 1]}` : last[0];
  const more = steps.length > 3 ? ` (${steps.length} steps this minute)` : "";
  return body.charAt(0).toUpperCase() + body.slice(1) + more + ".";
}

/** Close the agent's current window and publish it. `summary` overrides the generated line. */
export function postUpdate(h: RunHandle, agentId: string, opts: { final?: boolean; summary?: string; ticketId?: string | null } = {}) {
  const w = h.digest.get(agentId);
  const agent = h.state.agents[agentId];
  if (!agent) return;
  if (!w && !opts.summary) return;
  const steps = w?.steps ?? [];
  const artifacts = w?.artifacts ?? [];
  if (!opts.summary && !steps.length && !artifacts.length) return;
  h.digest.delete(agentId);
  h.emit("agent.update", {
    update: {
      id: newId("upd"),
      agentId,
      ticketId: opts.ticketId !== undefined ? opts.ticketId : w?.ticketId ?? agent.currentTicketId,
      ts: nowIso(),
      sinceTs: w?.sinceTs ?? nowIso(),
      summary: (opts.summary?.trim() || summarize(steps)).slice(0, 400),
      steps: steps.slice(-8),
      artifactIds: artifacts,
      final: !!opts.final,
    },
  });
}

/** A runtime-written update from the Chief of Staff (milestones). Free. */
export function orchestratorNote(h: RunHandle, summary: string, ticketId: string | null = null) {
  h.emit("agent.update", {
    update: { id: newId("upd"), agentId: ORCHESTRATOR_ID, ticketId, ts: nowIso(), sinceTs: nowIso(), summary, steps: [], artifactIds: [], final: true },
  });
}

/** Per-session clock that publishes windows older than the interval. */
export function startUpdateClock(h: RunHandle) {
  if (h.updateClock || h.isReplay) return;
  const every = Math.max(1000, Math.min(5000, intervalMs(h) / 3));
  h.updateClock = setInterval(() => {
    const phase = h.state.run?.phase;
    if (phase === "done" || phase === "failed") {
      clearInterval(h.updateClock);
      h.updateClock = undefined;
      return;
    }
    const due = intervalMs(h);
    for (const [agentId, w] of h.digest) {
      if (Date.now() - w.since >= due && (w.steps.length || w.artifacts.length)) postUpdate(h, agentId);
    }
  }, every);
  h.updateClock.unref();
}
