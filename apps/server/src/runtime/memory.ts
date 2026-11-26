// Session memory: durable facts every agent sees. Stored as events, so it lives in the
// session log and survives restarts and replays. See docs/04-domain-model.md (Memory).
import { ORCHESTRATOR_ID, type Agent, type MemoryEntry, type MemoryKind } from "@corp/shared";
import { newId, nowIso } from "../ids.ts";
import type { RunHandle } from "../runHandle.ts";

export function remember(h: RunHandle, source: string, kind: MemoryKind, text: string) {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return;
  h.emit("memory.added", { entry: { id: newId("mem"), ts: nowIso(), source, kind, text: t.slice(0, 1200) } });
}

const LABEL: Record<MemoryKind, string> = {
  context: "Context",
  deliverable: "Deliverable",
  decision: "Decision",
  feedback: "CEO feedback",
  result: "Result",
  note: "Note",
};

/**
 * Prompt section, sized for cheap models. Always: the CEO's context, deliverables and feedback.
 * Then the facts that matter to this agent (its own, its manager's, its department's, and the
 * results of tickets its work depends on), newest first, until the budget runs out. Everything
 * older is squeezed into one "Earlier" line so nothing silently disappears.
 */
export function memoryForPrompt(h: RunHandle, agent?: Agent, budgetChars = 3200): string {
  const all = h.state.memory;
  if (!all.length) return "";
  const who = (src: string) => (src === "ceo" ? "CEO" : src === "system" ? "System" : h.state.agents[src]?.name ?? src);
  const line = (m: MemoryEntry) => `- [${LABEL[m.kind]} · ${who(m.source)}] ${m.text}`;

  const pinned = all.filter((m) => m.kind === "context" || m.kind === "feedback" || m.kind === "deliverable");
  const rest = all.filter((m) => !pinned.includes(m));

  // Who this agent's work touches.
  const near = new Set<string>();
  if (agent) {
    near.add(agent.id);
    if (agent.reportsTo) near.add(agent.reportsTo);
    for (const a of Object.values(h.state.agents)) if (a.department === agent.department) near.add(a.id);
    const t = agent.currentTicketId ? h.state.tickets[agent.currentTicketId] : undefined;
    for (const d of t?.dependsOn ?? []) {
      const owner = h.state.tickets[d]?.ownerId;
      if (owner) near.add(owner);
    }
  }
  const everyone = !agent || agent.id === ORCHESTRATOR_ID;
  const score = (m: MemoryEntry) => (m.kind === "decision" ? 2 : 0) + (everyone || near.has(m.source) ? 2 : 0) + (m.kind === "result" ? 1 : 0);

  let used = pinned.reduce((n, m) => n + line(m).length + 1, 0);
  const keep = new Set<MemoryEntry>();
  const ranked = rest.map((m, i) => ({ m, i })).sort((a, b) => score(b.m) - score(a.m) || b.i - a.i);
  for (const { m } of ranked) {
    const len = line(m).length + 1;
    if (used + len > budgetChars) continue;
    keep.add(m);
    used += len;
  }
  const dropped = rest.filter((m) => !keep.has(m) && (everyone || near.has(m.source) || m.kind === "decision"));
  const out = [...pinned, ...rest.filter((m) => keep.has(m))].sort((a, b) => a.ts.localeCompare(b.ts)).map(line);
  if (dropped.length) {
    const squeezed = dropped.slice(-8).map((m) => m.text.split(/(?<=[.!?])\s/)[0].slice(0, 90)).join("; ");
    out.push(`- [Earlier, ${dropped.length} more] ${squeezed}${dropped.length > 8 ? "; …" : ""} (use recall for details)`);
  }
  return out.join("\n");
}

export function searchMemory(h: RunHandle, query?: string): string {
  const q = query?.toLowerCase().trim();
  const hits = h.state.memory.filter((m) => !q || m.text.toLowerCase().includes(q)).slice(-30);
  if (!hits.length) return q ? `Nothing in memory about "${query}".` : "Memory is empty.";
  return hits.map((m) => `- (${m.kind}) ${m.text}`).join("\n");
}
