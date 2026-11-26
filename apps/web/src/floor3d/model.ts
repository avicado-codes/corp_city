// What the 3D floor draws, independent of where it comes from (a live session or the landing sample).
import { ORCHESTRATOR_ID, type DepartmentId, type RunState } from "@corp/shared";
import { isLiveStatus } from "../ui/status";

export interface FloorNode {
  id: string;
  name: string;
  title: string;
  dept: DepartmentId | "ceo";
  parentId: string | null;
  live: boolean;
  /** Has at least one approved deliverable and nothing open. */
  done: boolean;
  /** One line for the nameplate: live activity, or what they're waiting on. */
  line: string;
  /** Latest update (id changes → pulse travels up to the manager). */
  updateId?: string;
  updateTs?: number;
  updateText?: string;
}

export const CEO_ID = "ceo";

export function floorFromState(s: RunState): FloorNode[] {
  const nodes: FloorNode[] = [
    { id: CEO_ID, name: "You", title: "CEO", dept: "ceo", parentId: null, live: false, done: false, line: s.run?.phase === "awaiting_approval" ? "Approve the team" : "Watching the floor" },
  ];
  const lastUpdate = new Map<string, { id: string; ts: number; text: string }>();
  for (const u of s.updates) lastUpdate.set(u.agentId, { id: u.id, ts: Date.parse(u.ts), text: u.summary });
  for (const id of s.agentOrder) {
    const a = s.agents[id];
    const mine = s.ticketOrder.map((t) => s.tickets[t]).filter((t) => t.ownerId === a.id && t.status !== "cancelled");
    const open = mine.filter((t) => t.status !== "done");
    const current = a.currentTicketId ? s.tickets[a.currentTicketId] : undefined;
    const blocked = open.find((t) => t.status === "blocked");
    const live = isLiveStatus(a.status);
    let line: string;
    if (live) line = a.activity || (current ? `On ${current.key}` : "Working");
    else if (a.status === "error") line = "Hit a problem";
    else if (mine.length && !open.length) line = `Delivered ${mine.length === 1 ? mine[0].key : `${mine.length} tickets`}`;
    else if (blocked) line = `Waiting on ${blocked.dependsOn.map((d) => s.tickets[d]?.key).filter(Boolean).join(", ")}`;
    else if (open.some((t) => t.status === "in_review")) line = "In review";
    else if (a.id === ORCHESTRATOR_ID) line = s.run?.phase === "done" ? "Wrapped up" : "Coordinating";
    else line = open.length ? "Up next" : "Idle";
    const lu = lastUpdate.get(a.id);
    nodes.push({
      id: a.id,
      name: a.name,
      title: a.title,
      dept: a.department,
      parentId: a.id === ORCHESTRATOR_ID ? CEO_ID : a.reportsTo && s.agents[a.reportsTo] ? a.reportsTo : ORCHESTRATOR_ID,
      live,
      done: a.id === ORCHESTRATOR_ID ? s.run?.phase === "done" : mine.length > 0 && open.length === 0,
      line,
      updateId: lu?.id,
      updateTs: lu?.ts,
      // The Chief of Staff's milestones live in the feed and toasts; on the floor they only pulse up to you.
      updateText: a.id === ORCHESTRATOR_ID ? undefined : lu?.text,
    });
  }
  return nodes;
}

export interface Placed extends FloorNode {
  x: number;
  z: number;
  tier: number;
  /** Height of the pedestal top. */
  top: number;
}

export const SLOT_X = 3.1;
export const TIER_Z = 3.1;
const STEP = 0.55;
const BASE = 0.32;

const DEPT_ORDER = ["exec", "research", "finance", "marketing", "engineering", "people", "ops"];

/** Tidy tree: each node is centred over its reports; higher rank stands further back and higher up. */
export function layout(nodes: FloorNode[]): { placed: Placed[]; width: number; depth: number; maxTop: number } {
  const byParent = new Map<string | null, FloorNode[]>();
  for (const n of nodes) {
    const list = byParent.get(n.parentId) ?? [];
    list.push(n);
    byParent.set(n.parentId, list);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => {
      const da = DEPT_ORDER.indexOf(a.dept), db = DEPT_ORDER.indexOf(b.dept);
      if (da !== db) return da - db;
      const ka = byParent.get(a.id)?.length ?? 0, kb = byParent.get(b.id)?.length ?? 0;
      return kb - ka;
    });
  }
  const widthOf = new Map<string, number>();
  const measure = (n: FloorNode): number => {
    const kids = byParent.get(n.id) ?? [];
    const w = Math.max(1, kids.reduce((s, k) => s + measure(k), 0));
    widthOf.set(n.id, w);
    return w;
  };
  const roots = byParent.get(null) ?? [];
  const total = roots.reduce((s, r) => s + measure(r), 0);
  let maxTier = 0;
  const raw: (FloorNode & { slot: number; tier: number })[] = [];
  const place = (n: FloorNode, left: number, tier: number) => {
    maxTier = Math.max(maxTier, tier);
    const w = widthOf.get(n.id)!;
    raw.push({ ...n, slot: left + w / 2, tier });
    let cursor = left;
    for (const k of byParent.get(n.id) ?? []) {
      place(k, cursor, tier + 1);
      cursor += widthOf.get(k.id)!;
    }
  };
  let cursor = 0;
  for (const r of roots) {
    place(r, cursor, 0);
    cursor += widthOf.get(r.id)!;
  }
  const placed = raw.map((n) => ({
    ...n,
    x: (n.slot - total / 2) * SLOT_X,
    z: (n.tier - maxTier / 2) * TIER_Z,
    top: BASE + (maxTier - n.tier) * STEP,
  }));
  return { placed, width: total * SLOT_X, depth: (maxTier + 1) * TIER_Z, maxTop: BASE + maxTier * STEP };
}
