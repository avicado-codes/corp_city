import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Move3d, PartyPopper, Radio } from "lucide-react";
import { ORCHESTRATOR_ID } from "@corp/shared";
import { useRun } from "../store/runStore";
import { floorFromState, CEO_ID } from "../floor3d/model";
import { UpdateCard } from "./UpdateCard";
import { Loading } from "./SessionLayout";

const Floor3D = lazy(() => import("../floor3d/Floor3D"));

export function FloorPage() {
  const s = useRun((st) => st.s);
  const runId = useRun((st) => st.runId)!;
  const caughtUp = useRun((st) => st.caughtUp);
  const send = useRun((st) => st.send);
  const nav = useNavigate();
  const [tick, setTick] = useState(0);
  const [filter, setFilter] = useState<string | null>(null);
  useEffect(() => {
    const t = window.setInterval(() => setTick((x) => x + 1), 4000);
    return () => window.clearInterval(t);
  }, []);
  // Recompute every few seconds so "just posted" bubbles fade on time.
  const nodes = useMemo(() => floorFromState(s), [s, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const updates = useMemo(() => [...s.updates].reverse().filter((u) => !filter || u.agentId === filter), [s.updates, filter]);
  const hired = s.agentOrder.length > 1;
  const done = s.run?.phase === "done";
  const wrap = [...s.messages].reverse().find((m) => m.from === ORCHESTRATOR_ID && m.to === "ceo" && m.kind === "status_report");
  const working = s.agentOrder.filter((id) => ["working", "reviewing"].includes(s.agents[id].status));

  if (!caughtUp && !s.run) return <Loading />;

  return (
    <div style={{ flex: "none", display: "grid", gridTemplateColumns: "minmax(0, 1fr) 380px", gridTemplateRows: "minmax(0, 1fr)", height: "calc(100vh - 51px)", overflow: "hidden" }} className="floor-grid">
      <section style={{ position: "relative", minWidth: 0, minHeight: 0, height: "100%" }} aria-label="Team floor">
        <div style={{ position: "absolute", left: 24, top: 18, zIndex: 12, pointerEvents: "none", maxWidth: "60%" }}>
          <h1 className="page-title">{s.run?.companyName || "Your company"}</h1>
          <p style={{ color: "var(--muted)", marginTop: 4, fontSize: 14.5 }}>
            {!hired
              ? "Your team appears here once you approve it."
              : done
                ? "Everything is delivered."
                : working.length
                  ? `${working.map((id) => s.agents[id].name).join(", ")} ${working.length === 1 ? "is" : "are"} working right now.`
                  : "Waiting for the next ticket to unblock."}
          </p>
        </div>
        <div style={{ position: "absolute", left: 24, bottom: 16, zIndex: 12, display: "flex", gap: 14, fontSize: 12.5, color: "var(--muted)", pointerEvents: "none", flexWrap: "wrap" }}>
          <Legend color="var(--live)" label="Working now" />
          <Legend color="var(--done)" label="Delivered" />
          <Legend color="var(--accent)" label="Reports to" line />
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Move3d size={14} /> Drag to turn · scroll to zoom · click anyone to open
          </span>
        </div>
        <AnimatePresence>
          {done && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="card"
              style={{ position: "absolute", left: 24, top: 124, zIndex: 14, maxWidth: 400, padding: "14px 16px", display: "flex", gap: 12, boxShadow: "var(--shadow-3)" }}
            >
              <PartyPopper size={20} color="var(--done)" style={{ flex: "none", marginTop: 2 }} />
              <div>
                <strong style={{ fontSize: 15 }}>Launch complete</strong>
                {wrap && <p style={{ fontSize: 14, color: "var(--muted)", marginTop: 3 }}>{wrap.text}</p>}
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <Link className="btn btn-primary btn-sm" to="../report">Read the launch report</Link>
                  <Link className="btn btn-sm" to="../work">All deliverables</Link>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {!hired && s.run && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", zIndex: 14, pointerEvents: "none" }}>
            <div className="card" style={{ padding: "18px 20px", maxWidth: 380, textAlign: "center", pointerEvents: "auto", boxShadow: "var(--shadow-2)" }}>
              <p style={{ fontWeight: 650 }}>No one is on the floor yet</p>
              <p style={{ color: "var(--muted)", fontSize: 14, marginTop: 4 }}>Approve the team your Chief of Staff proposed, and they start here.</p>
              <Link to="../team" className="btn btn-primary btn-sm" style={{ marginTop: 12 }}>Review the team</Link>
            </div>
          </div>
        )}
        <Suspense fallback={<Loading label="Building the floor…" />}>
          <Floor3D
            nodes={nodes}
            selectedId={filter}
            onSelect={(id) => {
              if (id === CEO_ID || id === ORCHESTRATOR_ID) nav(`/s/${runId}/chief`);
              else nav(`/s/${runId}/agents/${id}`);
            }}
          />
        </Suspense>
      </section>

      <aside style={{ borderLeft: "1px solid var(--line)", background: "var(--sunk)", display: "flex", flexDirection: "column", minHeight: 0, height: "100%", overflow: "hidden" }} aria-label="Live updates">
        <div style={{ padding: "14px 16px 10px", borderBottom: "1px solid var(--line)", background: "var(--panel)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Radio size={16} color={working.length ? "var(--live)" : "var(--faint)"} />
            <h2 style={{ fontSize: 16, fontWeight: 700 }}>Live updates</h2>
            <span className="num" style={{ marginLeft: "auto", fontSize: 12, color: "var(--faint)" }}>{s.updates.length}</span>
          </div>
          <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 3 }}>Each agent posts what it did about once a minute. Open one to talk to that agent or ask for a redo.</p>
          {hired && (
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 9 }} role="group" aria-label="Filter by agent">
              <Chip on={!filter} onClick={() => setFilter(null)}>Everyone</Chip>
              {s.agentOrder.map((id) => (
                <Chip key={id} on={filter === id} onClick={() => setFilter(filter === id ? null : id)}>
                  {s.agents[id].name}
                </Chip>
              ))}
            </div>
          )}
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 }} aria-live="polite">
          {updates.length === 0 && (
            <p style={{ color: "var(--faint)", fontSize: 14, padding: "20px 8px", textAlign: "center" }}>
              {hired ? "The first updates land within a minute of work starting." : "Updates start once your team is at work."}
            </p>
          )}
          <AnimatePresence initial={false}>
            {updates.slice(0, 80).map((u) => (
              <motion.div key={u.id} layout="position" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
                <UpdateCard
                  u={u}
                  s={s}
                  runId={runId}
                  linkToAgent
                  compact
                  onLike={u.agentId !== ORCHESTRATOR_ID && s.run?.provider !== "replay" ? () => void send({ type: "update.respond", updateId: u.id, verdict: "liked" }) : undefined}
                  onRedo={u.agentId !== ORCHESTRATOR_ID && u.ticketId && s.run?.provider !== "replay" ? () => nav(`/s/${runId}/agents/${u.agentId}?update=${u.id}&redo=1`) : undefined}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </aside>
    </div>
  );
}

function Legend({ color, label, line }: { color: string; label: string; line?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span style={line ? { width: 16, height: 2, background: color, borderRadius: 2 } : { width: 9, height: 9, borderRadius: 9, background: color }} /> {label}
    </span>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      style={{
        border: 0, cursor: "pointer", height: 26, padding: "0 10px", borderRadius: 99, fontSize: 12.5, fontWeight: 600, font: "inherit",
        background: on ? "var(--accent)" : "var(--bg-2)", color: on ? "var(--accent-ink)" : "var(--muted)",
      }}
    >
      <span style={{ fontSize: 12.5, fontWeight: 600 }}>{children}</span>
    </button>
  );
}
