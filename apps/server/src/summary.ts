// The small per-session record the Sessions list needs. Written next to the event log so the
// server can list every session without reading (or keeping in memory) all of their events.
import fs from "node:fs";
import path from "node:path";
import type { RunHandle } from "./runHandle.ts";

export interface RunSummary {
  id: string;
  title: string;
  companyName: string;
  phase?: string;
  provider?: string;
  billing?: string;
  vendor?: string;
  owner?: string;
  createdAt?: string;
  replayOf?: string;
  totalUsd: number;
  agents: number;
  ticketsDone: number;
  ticketsTotal: number;
  deliverables: string[];
  needsKey: boolean;
  lastTs?: string;
  /** Last event seq the summary was built from. */
  lastSeq: number;
}

export function summarize(h: RunHandle): RunSummary {
  const s = h.state;
  const tickets = s.ticketOrder.map((id) => s.tickets[id]).filter((t) => t.kind === "work");
  return {
    id: h.id,
    title: s.run?.title ?? "",
    companyName: s.run?.companyName ?? "",
    phase: s.run?.phase,
    provider: s.run?.provider,
    billing: s.run?.billing,
    vendor: s.run?.llm?.vendor,
    owner: s.run?.owner,
    createdAt: s.run?.createdAt,
    replayOf: s.run?.replayOf,
    totalUsd: s.ledger.totalUsd,
    agents: s.agentOrder.length,
    ticketsDone: tickets.filter((t) => t.status === "done").length,
    ticketsTotal: tickets.length,
    deliverables: s.run?.deliverables ?? [],
    needsKey: h.keyBlocking,
    lastTs: s.updates.at(-1)?.ts ?? s.messages.at(-1)?.ts ?? s.run?.createdAt,
    lastSeq: s.lastSeq,
  };
}

export const summaryPath = (dir: string) => path.join(dir, "summary.json");

const pending = new Map<string, NodeJS.Timeout>();

/** Debounced async write: bursts of events cost one small write. */
export function scheduleSummary(h: RunHandle) {
  if (pending.has(h.id)) return;
  const t = setTimeout(() => {
    pending.delete(h.id);
    fs.promises.writeFile(summaryPath(h.dir), JSON.stringify(summarize(h))).catch(() => {});
  }, 1500);
  t.unref();
  pending.set(h.id, t);
}

export function readSummary(dir: string): RunSummary | null {
  try {
    return JSON.parse(fs.readFileSync(summaryPath(dir), "utf8")) as RunSummary;
  } catch {
    return null;
  }
}
