import fs from "node:fs";
import path from "node:path";
import {
  applyEvent,
  emptyState,
  type AnyEvent,
  type CorpEvent,
  type EventMap,
  type EventType,
  type RunState,
  type TurnPurpose,
} from "@corp/shared";
import { newId, nowIso } from "./ids.ts";
import { JsonlEventStore, type EventStore } from "./persistence.ts";

/** A unit of agent work waiting in an agent's queue. Ticket work is picked by the scheduler instead. */
export type Job =
  | { kind: "pitch"; agentId: string }
  | { kind: "plan"; agentId: string }
  | { kind: "review"; agentId: string; ticketId: string }
  | { kind: "message"; agentId: string; messageId: string }
  | { kind: "ticket"; agentId: string; ticketId: string; nudge?: boolean };

export const purposeOf = (j: Job): TurnPurpose => j.kind;

export interface RunningTurn {
  job: Job;
  abort: AbortController;
  startedAt: number;
}

type Listener = (e: AnyEvent) => void;

/**
 * One company run: authoritative in-memory state, append-only event log, and
 * the runtime bookkeeping that never leaves the server (queues, tokens, running turns).
 */
export class RunHandle {
  readonly id: string;
  readonly dir: string;
  readonly workspace: string;
  readonly logPath: string;
  readonly events: EventStore;
  state: RunState = emptyState();
  /** Every event of this run, in order: WebSocket catch-up reads this instead of the file. */
  readonly log: AnyEvent[] = [];
  private seq = 0;
  private listeners = new Set<Listener>();

  queues = new Map<string, Job[]>();
  running = new Map<string, RunningTurn>();
  /** agentId → MCP bearer token (secret, never emitted). */
  tokens = new Map<string, string>();
  /** Artifacts submitted during each agent's current turn. */
  turnArtifacts = new Map<string, Set<string>>();
  /** ticketId → number of "you didn't submit" nudges already sent. */
  nudges = new Map<string, number>();
  /** Tickets that failed twice; they stay blocked until the CEO or Orchestrator intervenes. */
  stuck = new Set<string>();
  /** Agents the CEO stopped; they only take CEO messages until messaged. */
  pausedAgents = new Set<string>();
  /** Budget warnings already emitted, keyed "scope:id:level". */
  budgetFlags = new Set<string>();
  pitchRounds = 0;
  /** CEO clicked "Skip questions": the next pitch turn must finalize. */
  skipQuestions = false;
  /** The one-time "you forgot finalize_org" retry has been used. */
  forcedFinalize = false;
  paused = false;
  /** Replay runs are driven by the replayer, never by the scheduler. */
  isReplay = false;
  /** The CEO's model API key (any vendor). Memory only: never emitted, logged or written to disk. */
  apiKey: string | undefined;
  /** Activity collected since each agent's last update (agentId → window). */
  digest = new Map<string, { since: number; sinceTs: string; steps: string[]; artifacts: string[]; ticketId: string | null }>();
  /** CEO asked for a redo while the ticket was still in progress: ticketId → notes. */
  pendingRedo = new Map<string, string>();
  updateClock: NodeJS.Timeout | undefined;

  constructor(runsDir: string, id: string) {
    this.id = id;
    this.dir = path.join(runsDir, id);
    this.workspace = path.join(this.dir, "workspace");
    this.logPath = path.join(this.dir, "events.jsonl");
    this.events = new JsonlEventStore(this.logPath);
    for (const d of ["", "workspace", "workspace/uploads", "workspace/wiki", "workspace/agents", "workspace/artifacts", "workspace/site", "mcp"]) {
      fs.mkdirSync(path.join(this.dir, d), { recursive: true });
    }
  }

  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit<T extends EventType>(type: T, payload: EventMap[T]): CorpEvent<T> {
    const event = {
      id: newId("evt"),
      runId: this.id,
      seq: ++this.seq,
      ts: nowIso(),
      type,
      payload,
    } as CorpEvent<T>;
    this.ingest(event as unknown as AnyEvent, true);
    return event;
  }

  /** Apply an already-built event (used when loading from disk). */
  ingest(event: AnyEvent, persist: boolean) {
    this.seq = Math.max(this.seq, event.seq);
    applyEvent(this.state, event);
    this.log.push(event);
    if (persist) this.events.append(event);
    for (const l of this.listeners) {
      try {
        l(event);
      } catch (err) {
        console.error("[run] listener error", err);
      }
    }
  }

  eventsSince(since: number): AnyEvent[] {
    if (since <= 0) return this.log.slice();
    // Binary search: seqs are strictly increasing.
    let lo = 0;
    let hi = this.log.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.log[mid].seq <= since) lo = mid + 1;
      else hi = mid;
    }
    return this.log.slice(lo);
  }

  /** Live sessions billed to an API key can't run after a restart until the CEO re-enters the key. */
  get needsKey(): boolean {
    return !this.isReplay && this.state.run?.billing === "api_key" && !this.apiKey;
  }

  /**
   * Whether the founder should be asked for the key now: a session that is still running, or a
   * finished one with new work queued (a chat or a redo). A finished session with nothing waiting
   * doesn't need the key, so it shouldn't show as paused.
   */
  get keyBlocking(): boolean {
    if (!this.needsKey) return false;
    const phase = this.state.run?.phase;
    if (phase !== "done" && phase !== "failed") return true;
    for (const q of this.queues.values()) if (q.length) return true;
    return false;
  }

  enqueue(job: Job, front = false) {
    const q = this.queues.get(job.agentId) ?? [];
    if (front) q.unshift(job);
    else q.push(job);
    this.queues.set(job.agentId, q);
  }

  agentDir(agentId: string) {
    const d = path.join(this.workspace, "agents", agentId);
    fs.mkdirSync(d, { recursive: true });
    return d;
  }

  /** Resolve a workspace-relative path and refuse anything that escapes the workspace. */
  resolveInWorkspace(rel: string): string {
    const abs = path.resolve(this.workspace, rel);
    if (abs !== this.workspace && !abs.startsWith(this.workspace + path.sep)) {
      throw new Error(`Path escapes the workspace: ${rel}`);
    }
    return abs;
  }
}
