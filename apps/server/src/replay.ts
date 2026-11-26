// Re-emits a recorded run as a new run with the original timing (scaled). No agents run.
import fs from "node:fs";
import type { AnyEvent } from "@corp/shared";
import { config } from "./config.ts";
import { newId } from "./ids.ts";
import type { RunHandle } from "./runHandle.ts";
import { store } from "./store.ts";

const MAX_GAP_MS = 4000;

export function startReplay(sourceId: string, speed = config.replaySpeed): RunHandle {
  const src = store.get(sourceId);
  if (!src || !fs.existsSync(src.logPath)) throw new Error("Unknown run");
  const events = src.eventsSince(0);
  if (!events.length) throw new Error("That run has no events");

  const h = store.create(newId("run"));
  h.isReplay = true;
  // Artifacts and photos must exist for the viewer, so copy the workspace up front.
  fs.cpSync(src.workspace, h.workspace, { recursive: true });

  let i = 0;
  let prevTs = Date.parse(events[0].ts);
  const step = () => {
    if (i >= events.length) return;
    const e = events[i++] as AnyEvent;
    const payload: any = structuredClone(e.payload);
    if (e.type === "run.created") {
      payload.run = { ...payload.run, id: h.id, provider: "replay", replayOf: sourceId };
    }
    h.emit(e.type, payload);
    if (i < events.length) {
      const next = Date.parse(events[i].ts);
      const gap = Math.min(MAX_GAP_MS, Math.max(0, next - prevTs)) / Math.max(0.1, speed);
      prevTs = next;
      setTimeout(step, gap);
    }
  };
  setTimeout(step, 50);
  return h;
}

/** Exposed for tests: how long a replay would take. */
export function replayDurationMs(sourceId: string, speed = 1) {
  const src = store.get(sourceId);
  if (!src) return 0;
  const ev = src.eventsSince(0);
  let total = 0;
  for (let i = 1; i < ev.length; i++) total += Math.min(MAX_GAP_MS, Date.parse(ev[i].ts) - Date.parse(ev[i - 1].ts));
  return total / speed;
}
