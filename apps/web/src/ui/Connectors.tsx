// Connector UI: monogram marks, the picker on New session, and the "send to" strip on a deliverable.
// Everything here is a simulated hand-off (see lib/connectors.ts).
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Plug } from "lucide-react";
import { CONNECTORS, CONNECTORS_BY_ID, forDeliverables, forRole, useConnected, useSent, type Connector } from "../lib/connectors";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ConnectorMark({ c, size = 28 }: { c: Connector; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="conn-mark"
      style={{ width: size, height: size, borderRadius: size * 0.28, background: c.bg, color: c.fg, fontSize: size * (c.mark.length > 1 ? 0.4 : 0.5) }}
    >
      {c.mark}
    </span>
  );
}

/** New session: connect the tools the ticked deliverables would go to. */
export function ConnectorPicker({ picks }: { picks: string[] }) {
  const [connected, setConnected] = useConnected();
  const [busy, setBusy] = useState<string | null>(null);
  const relevant = forDeliverables(picks);
  const list = [...relevant, ...CONNECTORS.filter((c) => !relevant.includes(c))];
  const toggle = async (c: Connector) => {
    if (connected.includes(c.id)) return setConnected(c.id, false);
    setBusy(c.id);
    await wait(850);
    setConnected(c.id, true);
    setBusy(null);
  };
  return (
    <div className="conn-grid" role="group" aria-label="Connectors">
      {list.map((c) => {
        const on = connected.includes(c.id);
        const rel = relevant.includes(c);
        return (
          <motion.button
            key={c.id}
            layout
            type="button"
            className={`conn-tile${on ? " on" : ""}${rel || !picks.length ? "" : " dim"}`}
            aria-pressed={on}
            onClick={() => void toggle(c)}
            disabled={busy === c.id}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
          >
            <ConnectorMark c={c} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 650, fontSize: 14 }}>{c.name}</span>
              <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)", lineHeight: 1.3 }}>{c.does}</span>
            </span>
            <span className={`conn-state${on ? " on" : ""}`}>
              {busy === c.id ? "Connecting…" : on ? <><Check size={12} strokeWidth={3} /> Connected</> : "Connect"}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

/** Deliverable viewer: send this file to the tools that take it. */
export function SendBar({ runId, artifactId, roleId }: { runId: string; artifactId: string; roleId: string | undefined }) {
  const [connected, setConnected] = useConnected();
  const [sent, markSent] = useSent(runId);
  const [busy, setBusy] = useState<{ id: string; step: string } | null>(null);
  const targets = forRole(roleId);
  if (!targets.length) return null;
  const done = sent[artifactId] ?? [];
  const send = async (c: Connector) => {
    if (!connected.includes(c.id)) {
      setBusy({ id: c.id, step: `Connecting ${c.name}…` });
      await wait(800);
      setConnected(c.id, true);
    }
    setBusy({ id: c.id, step: `Sending to ${c.name}…` });
    await wait(1100);
    markSent(artifactId, c.id);
    setBusy(null);
  };
  return (
    <div className="send-bar">
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--muted)", fontWeight: 600 }}>
        <Plug size={14} /> Send to
      </span>
      {targets.map((c) => {
        const isDone = done.includes(c.id);
        const isBusy = busy?.id === c.id;
        return (
          <button key={c.id} type="button" className={`send-btn${isDone ? " done" : ""}`} onClick={() => void send(c)} disabled={!!busy || isDone} title={c.does}>
            <ConnectorMark c={c} size={20} />
            <span>{isDone ? `In ${c.name}` : connected.includes(c.id) ? `${c.verb} ${c.name}` : `Connect ${c.name}`}</span>
            {isDone && <Check size={13} strokeWidth={3} color="var(--done)" />}
            {isBusy && <motion.span className="send-progress" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.8, ease: "easeInOut" }} />}
          </button>
        );
      })}
      <AnimatePresence mode="wait">
        <motion.span key={busy?.step ?? "note"} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ fontSize: 12.5, color: "var(--faint)", marginLeft: "auto" }}>
          {busy?.step ?? "Demo connectors: the hand-off is simulated."}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

/** Tiny stack of marks on a deliverable tile once it's been sent somewhere. */
export function SentMarks({ runId, artifactId }: { runId: string; artifactId: string }) {
  const [sent] = useSent(runId);
  const list = (sent[artifactId] ?? []).map((id) => CONNECTORS_BY_ID[id]).filter(Boolean);
  if (!list.length) return null;
  return (
    <span className="sent-marks" title={`Sent to ${list.map((c) => c.name).join(", ")}`}>
      {list.map((c) => (
        <ConnectorMark key={c.id} c={c} size={18} />
      ))}
    </span>
  );
}
