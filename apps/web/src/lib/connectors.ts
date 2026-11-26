// Connectors: the tools a founder would send finished deliverables to. This is a demo of the flow
// only. Connecting and sending are simulated in the browser and nothing leaves this computer.
// Connections belong to the account (like real integrations), sends to the session.
import { useSyncExternalStore } from "react";
import { getUser } from "./user";

export interface Connector {
  id: string;
  name: string;
  /** What this tool would receive, in one short line. */
  does: string;
  /** Deliverable ids (New session) it's useful for. */
  deliverables: string[];
  /** Author roles whose files it accepts (deliverable viewer). "*" = any. */
  roles: string[];
  /** Monogram tile, in the tool's own colours. */
  mark: string;
  bg: string;
  fg: string;
  /** Verb on the send button and what the result is called. */
  verb: string;
  result: string;
}

export const CONNECTORS: Connector[] = [
  { id: "canva", name: "Canva", does: "Brand kit and launch posts as editable designs", deliverables: ["brand", "social", "copy"], roles: ["designer", "social_media", "copywriter"], mark: "C", bg: "linear-gradient(135deg,#00c4cc,#7d2ae8)", fg: "#fff", verb: "Open in", result: "design" },
  { id: "premiere", name: "Adobe Premiere Pro", does: "The promo cut as a project, captions on their own track", deliverables: ["video"], roles: ["video_producer"], mark: "Pr", bg: "#00005b", fg: "#9999ff", verb: "Send to", result: "project" },
  { id: "figma", name: "Figma", does: "Palette, type and the landing page as frames", deliverables: ["brand", "website"], roles: ["designer", "web_developer"], mark: "F", bg: "#1e1e1e", fg: "#a259ff", verb: "Open in", result: "file" },
  { id: "gdocs", name: "Google Docs", does: "Plans, research and playbooks as shareable docs", deliverables: ["plan_doc", "research", "ops", "support", "legal", "onboarding", "copy"], roles: ["editor", "market_analyst", "ops_manager", "support", "legal", "hr", "copywriter", "orchestrator", "product_manager"], mark: "D", bg: "#4285f4", fg: "#fff", verb: "Save to", result: "doc" },
  { id: "gsheets", name: "Google Sheets", does: "The pricing table, with the margin formulas kept", deliverables: ["pricing"], roles: ["cfo"], mark: "S", bg: "#0f9d58", fg: "#fff", verb: "Save to", result: "sheet" },
  { id: "notion", name: "Notion", does: "Every deliverable in one team wiki", deliverables: ["*"], roles: ["*"], mark: "N", bg: "#ffffff", fg: "#111111", verb: "Add to", result: "page" },
  { id: "shopify", name: "Shopify", does: "Products and prices into your store", deliverables: ["pricing", "website"], roles: ["cfo", "web_developer"], mark: "S", bg: "#95bf47", fg: "#fff", verb: "Push to", result: "products" },
  { id: "buffer", name: "Buffer", does: "Launch-week posts scheduled to Instagram", deliverables: ["social"], roles: ["social_media"], mark: "B", bg: "#231f20", fg: "#fff", verb: "Schedule in", result: "queue" },
];

export const CONNECTORS_BY_ID = Object.fromEntries(CONNECTORS.map((c) => [c.id, c]));

export const forDeliverables = (picks: string[]) =>
  CONNECTORS.filter((c) => c.deliverables.includes("*") ? picks.length > 0 : c.deliverables.some((d) => picks.includes(d)));

export const forRole = (roleId: string | undefined) => CONNECTORS.filter((c) => c.roles.includes("*") || (!!roleId && c.roles.includes(roleId)));

// ───────────────────────────── storage (per browser; a demo)

const read = <T,>(k: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode: lasts for this tab */
  }
};

let version = 0;
let listeners: (() => void)[] = [];
const bump = () => {
  version++;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.push(l);
  const onStorage = (e: StorageEvent) => e.key?.startsWith("corp.conn") && bump();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners = listeners.filter((x) => x !== l);
    window.removeEventListener("storage", onStorage);
  };
};
const useVersion = () => useSyncExternalStore(subscribe, () => version);

const connKey = () => `corp.conn.${getUser()?.handle ?? "anon"}`;
const sentKey = (runId: string) => `corp.conn.sent.${runId}`;

export function useConnected(): [string[], (id: string, on: boolean) => void] {
  useVersion();
  const list = read<string[]>(connKey(), []);
  const set = (id: string, on: boolean) => {
    const cur = read<string[]>(connKey(), []);
    write(connKey(), on ? [...new Set([...cur, id])] : cur.filter((x) => x !== id));
    bump();
  };
  return [list, set];
}

/** connectorId[] each artifact has been sent to, in this session. */
export function useSent(runId: string): [Record<string, string[]>, (artifactId: string, connectorId: string) => void] {
  useVersion();
  const map = read<Record<string, string[]>>(sentKey(runId), {});
  const mark = (artifactId: string, connectorId: string) => {
    const cur = read<Record<string, string[]>>(sentKey(runId), {});
    cur[artifactId] = [...new Set([...(cur[artifactId] ?? []), connectorId])];
    write(sentKey(runId), cur);
    bump();
  };
  return [map, mark];
}
