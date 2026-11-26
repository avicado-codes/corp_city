import { getUser } from "../lib/user";
import { create } from "zustand";
import { produce, setAutoFreeze } from "immer";
import { applyEvent, emptyState, ORCHESTRATOR_ID, type AnyEvent, type RunState, type ServerFrame } from "@corp/shared";
import { api, ApiError, type RunCommand } from "../lib/api";
import { clip } from "../lib/format";

setAutoFreeze(false);

export interface Toast {
  id: number;
  tone: "info" | "error" | "ok";
  text: string;
  /** Optional in-app link, e.g. to the report or an agent page. */
  href?: string;
  action?: string;
}

/** Something the Chief of Staff (or a direct report) told the CEO. Shown in the bell and on the Chief page. */
export interface Note {
  id: string;
  ts: string;
  seq: number;
  from: string;
  text: string;
  href?: string;
}

type Conn = "idle" | "connecting" | "live" | "offline";

interface Store {
  runId: string | null;
  s: RunState;
  conn: Conn;
  caughtUp: boolean;
  needsKey: boolean;
  toasts: Toast[];
  notes: Note[];
  readSeq: number;
  open: (runId: string) => void;
  closeRun: () => void;
  send: (cmd: RunCommand) => Promise<boolean>;
  toast: (text: string, tone?: Toast["tone"], link?: { href: string; action: string }) => void;
  dismissToast: (id: number) => void;
  markRead: () => void;
  setNeedsKey: (v: boolean) => void;
}

let toastSeq = 1;
let socket: WebSocket | null = null;
let retry = 0;
let retryTimer: number | undefined;
let queue: (AnyEvent | "caught_up")[] = [];
let flushScheduled = false;

const readKey = (runId: string) => `corp.read.${runId}`;
const loadRead = (runId: string) => {
  try {
    return Number(localStorage.getItem(readKey(runId)) ?? 0) || 0;
  } catch {
    return 0;
  }
};

export const useRun = create<Store>((set, get) => ({
  runId: null,
  s: emptyState(),
  conn: "idle",
  caughtUp: false,
  needsKey: false,
  toasts: [],
  notes: [],
  readSeq: 0,

  open(runId) {
    if (get().runId === runId && socket) return;
    teardown();
    set({ runId, s: emptyState(), caughtUp: false, notes: [], readSeq: loadRead(runId), needsKey: false });
    connect(runId);
    api
      .run(runId)
      .then((st) => get().runId === runId && set({ needsKey: !!st.needsKey }))
      .catch(() => {});
  },
  closeRun() {
    teardown();
    set({ runId: null, s: emptyState(), conn: "idle", caughtUp: false, notes: [] });
  },
  async send(cmd) {
    const runId = get().runId;
    if (!runId) return false;
    try {
      const r = await api.command(runId, cmd);
      if (r.needsKey && get().runId === runId) set({ needsKey: true });
      return true;
    } catch (err) {
      get().toast(err instanceof ApiError ? err.message : "That didn't go through. Try again.", "error");
      return false;
    }
  },
  toast(text, tone = "info", link) {
    const id = toastSeq++;
    set((st) => ({ toasts: [...st.toasts.slice(-3), { id, tone, text, href: link?.href, action: link?.action }] }));
    window.setTimeout(() => get().dismissToast(id), tone === "error" ? 8000 : link ? 7000 : 4500);
  },
  dismissToast: (id) => set((st) => ({ toasts: st.toasts.filter((t) => t.id !== id) })),
  markRead() {
    const { runId, notes } = get();
    const seq = notes.at(-1)?.seq ?? 0;
    if (!runId || seq <= get().readSeq) return;
    try {
      localStorage.setItem(readKey(runId), String(seq));
    } catch {
      /* ignore */
    }
    set({ readSeq: seq });
  },
  setNeedsKey: (needsKey) => set({ needsKey }),
}));

function teardown() {
  window.clearTimeout(retryTimer);
  queue = [];
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
}

function connect(runId: string) {
  useRun.setState({ conn: "connecting" });
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const user = getUser();
  const ws = new WebSocket(`${proto}://${location.host}/ws${user ? `?user=${encodeURIComponent(user.handle)}` : ""}`);
  socket = ws;
  ws.onopen = () => {
    retry = 0;
    ws.send(JSON.stringify({ type: "subscribe", runId, sinceSeq: useRun.getState().s.lastSeq }));
  };
  ws.onmessage = (msg) => {
    let frame: ServerFrame;
    try {
      frame = JSON.parse(String(msg.data));
    } catch {
      return;
    }
    if (frame.type === "event") enqueue(frame.event);
    else if (frame.type === "caught_up") enqueue("caught_up");
    else if (frame.type === "ack" && !frame.ok && frame.error) useRun.getState().toast(frame.error, "error");
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    useRun.setState({ conn: "offline", caughtUp: false });
    const wait = Math.min(8000, 600 * 2 ** retry++);
    retryTimer = window.setTimeout(() => {
      if (useRun.getState().runId === runId) connect(runId);
    }, wait);
  };
}

function enqueue(item: AnyEvent | "caught_up") {
  queue.push(item);
  if (flushScheduled) return;
  flushScheduled = true;
  const run = () => {
    flushScheduled = false;
    flush();
  };
  if (document.hidden) window.setTimeout(run, 50);
  else requestAnimationFrame(run);
}

interface Live {
  toasts: Parameters<Store["toast"]>[];
}

function flush() {
  const items = queue;
  queue = [];
  if (!items.length) return;
  const st = useRun.getState();
  let live = st.caughtUp;
  const notes: Note[] = [];
  const out: Live = { toasts: [] };
  const next = produce(st.s, (d) => {
    for (const it of items) {
      if (it === "caught_up") {
        live = true;
        continue;
      }
      if (it.seq <= d.lastSeq) continue;
      applyEvent(d as RunState, it);
      const n = noteFor(d as RunState, it, st.runId!);
      if (n) notes.push(n);
      if (live) liveEffects(d as RunState, it, st.runId!, out);
    }
  });
  useRun.setState({
    s: next,
    caughtUp: live,
    conn: "live",
    notes: notes.length ? [...st.notes, ...notes].slice(-200) : st.notes,
  });
  for (const t of out.toasts) st.toast(...t);
}

/** The Chief of Staff keeps the CEO posted: milestones, questions and the wrap-up. */
function noteFor(s: RunState, e: AnyEvent, runId: string): Note | null {
  const base = `/s/${runId}`;
  if (e.type === "agent.update" && e.payload.update.agentId === ORCHESTRATOR_ID) {
    return { id: e.id, ts: e.ts, seq: e.seq, from: ORCHESTRATOR_ID, text: e.payload.update.summary, href: `${base}/floor` };
  }
  if (e.type === "chat.message") {
    const m = e.payload.message;
    if (m.to !== "ceo" || m.from === "ceo") return null;
    const href = m.from === ORCHESTRATOR_ID ? `${base}/chief` : `${base}/agents/${m.from}`;
    return { id: e.id, ts: e.ts, seq: e.seq, from: m.from, text: m.text, href };
  }
  if (e.type === "org.proposal_ready") {
    return { id: e.id, ts: e.ts, seq: e.seq, from: ORCHESTRATOR_ID, text: `Your team for ${e.payload.companyName} is ready for approval.`, href: `${base}/team` };
  }
  void s;
  return null;
}

function liveEffects(s: RunState, e: AnyEvent, runId: string, out: Live) {
  const base = `/s/${runId}`;
  switch (e.type) {
    case "org.proposal_ready":
      if (!location.pathname.endsWith("/team")) out.toasts.push([`Your team for ${e.payload.companyName} is ready for approval.`, "info", { href: `${base}/team`, action: "Review team" }]);
      break;
    case "chat.message": {
      const m = e.payload.message;
      if (m.to !== "ceo" || m.from === "ceo") break;
      const a = s.agents[m.from];
      const where = m.from === ORCHESTRATOR_ID ? `${base}/chief` : `${base}/agents/${m.from}`;
      const visible = location.pathname === where || (m.from === ORCHESTRATOR_ID && location.pathname.endsWith("/team"));
      if (!visible) out.toasts.push([`${a?.name ?? "Agent"}: ${clip(m.text, 140)}`, "info", { href: where, action: "Open" }]);
      break;
    }
    case "agent.update":
      if (e.payload.update.agentId === ORCHESTRATOR_ID && !location.pathname.endsWith("/floor")) {
        out.toasts.push([`${s.agents[ORCHESTRATOR_ID]?.name ?? "Chief of Staff"}: ${clip(e.payload.update.summary, 140)}`, "info", { href: `${base}/floor`, action: "Floor" }]);
      }
      break;
    case "report.published":
      out.toasts.push(["The launch report is ready.", "ok", { href: `${base}/report`, action: "Read report" }]);
      break;
    case "system.error":
      out.toasts.push([e.payload.message, "error"]);
      break;
  }
}

export const agentById = (s: RunState, id: string | null | undefined) => (id ? s.agents[id] : undefined);
