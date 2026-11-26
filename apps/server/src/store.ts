// Sessions on disk and in memory. Every session is listed from its small summary.json; its full
// event log is read only when something opens it (lazy), or at boot if it was still running.
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.ts";
import { RunHandle } from "./runHandle.ts";
import { readSummary, scheduleSummary, summarize, summaryPath, type RunSummary } from "./summary.ts";

const runs = new Map<string, RunHandle>();
/** Sessions on disk that haven't been opened since boot. */
const index = new Map<string, RunSummary>();
/** MCP bearer token → owner. */
const tokenIndex = new Map<string, { runId: string; agentId: string }>();

function track(h: RunHandle) {
  runs.set(h.id, h);
  index.delete(h.id);
  h.on(() => scheduleSummary(h));
}

function hydrate(id: string): RunHandle | undefined {
  const dir = path.join(config.runsDir, id);
  if (!fs.existsSync(path.join(dir, "events.jsonl"))) return undefined;
  const h = new RunHandle(config.runsDir, id);
  for (const e of h.events.readAll()) h.ingest(e, false);
  if (h.state.run?.provider === "replay") h.isReplay = true;
  track(h);
  return h;
}

const FINISHED = new Set(["done", "failed"]);

export const store = {
  create(id: string): RunHandle {
    const h = new RunHandle(config.runsDir, id);
    track(h);
    return h;
  },
  /** Opens (and keeps in memory) a session on first access. */
  get(id: string): RunHandle | undefined {
    if (!/^run_[A-Za-z0-9_-]+$/.test(id)) return undefined;
    return runs.get(id) ?? (index.has(id) ? hydrate(id) : undefined);
  },
  remove(id: string) {
    runs.delete(id);
    index.delete(id);
  },
  list(): RunSummary[] {
    const all = [...index.values(), ...[...runs.values()].map(summarize)];
    return all.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  },
  registerToken(token: string, runId: string, agentId: string) {
    tokenIndex.set(token, { runId, agentId });
  },
  resolveToken(token: string) {
    return tokenIndex.get(token);
  },
  /**
   * Index every session on disk. Finished ones stay on disk until opened; unfinished ones are
   * loaded now so the caller can put their interrupted work back in the queue.
   */
  loadFromDisk(): RunHandle[] {
    fs.mkdirSync(config.runsDir, { recursive: true });
    const unfinished: RunHandle[] = [];
    for (const id of fs.readdirSync(config.runsDir)) {
      const dir = path.join(config.runsDir, id);
      const log = path.join(dir, "events.jsonl");
      if (!fs.existsSync(log)) continue;
      const sum = readSummary(dir);
      const fresh = sum && fs.statSync(summaryPath(dir)).mtimeMs >= fs.statSync(log).mtimeMs;
      if (fresh && sum && (FINISHED.has(sum.phase ?? "") || sum.provider === "replay")) {
        index.set(id, { ...sum, needsKey: false });
        continue;
      }
      const h = hydrate(id);
      if (!h) continue;
      if (!h.isReplay && h.state.run && !FINISHED.has(h.state.run.phase)) unfinished.push(h);
      else {
        // Finished: write its summary, then let it go until someone opens it.
        fs.writeFileSync(summaryPath(dir), JSON.stringify(summarize(h)));
        runs.delete(id);
        index.set(id, summarize(h));
      }
    }
    return unfinished;
  },
  /** Sessions currently in memory. */
  open(): RunHandle[] {
    return [...runs.values()];
  },
  /** Wait for pending event writes (used on shutdown). */
  async flushAll() {
    await Promise.all([...runs.values()].map((h) => h.events.flush()));
  },
};
