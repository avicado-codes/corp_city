import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Brain, ExternalLink, FileDown, Plus } from "lucide-react";
import { DEPARTMENTS, ORCHESTRATOR_ID, type DepartmentId, type MemoryKind } from "@corp/shared";
import { useRun } from "../store/runStore";
import { Avatar } from "../ui/Avatar";
import { Composer } from "../ui/Composer";
import { Markdown } from "../ui/Markdown";
import { fileUrl } from "../lib/api";
import { ago, clock, duration, engineOf, usd } from "../lib/format";
import { Loading } from "./SessionLayout";
import { Empty } from "./WorkPages";
import { UpdateCard } from "./UpdateCard";
import { PrintDoc, longDate, printAsPdf } from "../ui/PrintDoc";

// ───────────────────────────── Chief of Staff

export function ChiefPage() {
  const s = useRun((st) => st.s);
  const runId = useRun((st) => st.runId)!;
  const send = useRun((st) => st.send);
  const markRead = useRun((st) => st.markRead);
  const notes = useRun((st) => st.notes);
  const caughtUp = useRun((st) => st.caughtUp);
  const ava = s.agents[ORCHESTRATOR_ID];
  const list = s.messages.filter((m) => m.threadId === "orchestrator");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [list.length]);
  useEffect(() => {
    markRead();
  }, [notes.length, markRead]);
  const milestones = useMemo(() => s.updates.filter((u) => u.agentId === ORCHESTRATOR_ID).reverse(), [s.updates]);
  if (!caughtUp && !s.run) return <Loading />;
  const thinking = ava && (ava.status === "working" || ava.status === "messaging");
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 360px", flex: 1, minHeight: 0 }} className="chief-grid">
      <section style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 51px)", minWidth: 0 }} aria-label="Conversation">
        <header style={{ padding: "22px 32px 14px", display: "flex", gap: 14, alignItems: "center", borderBottom: "1px solid var(--line)" }}>
          {ava && <Avatar seed={ava.id + ava.name} color={DEPARTMENTS.exec.color} size={48} headset />}
          <div>
            <h1 className="page-title" style={{ fontSize: 24 }}>{ava?.name ?? "Chief of Staff"}</h1>
            <p style={{ color: thinking ? "var(--live-ink)" : "var(--muted)", fontSize: 14 }}>
              {thinking ? ava?.activity || "Thinking…" : "Your Chief of Staff. Ask for a status, change priorities, or redirect anyone."}
            </p>
          </div>
        </header>
        <div style={{ flex: 1, overflowY: "auto", padding: "20px 32px", display: "flex", flexDirection: "column", gap: 12 }}>
          {list.map((m) => {
            const mine = m.from === "ceo";
            return (
              <div key={m.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "min(680px, 86%)" }}>
                <div style={{ padding: "10px 14px", borderRadius: 14, fontSize: 15, lineHeight: 1.5, background: mine ? "var(--accent)" : "var(--panel)", color: mine ? "var(--accent-ink)" : "var(--text)", boxShadow: mine ? undefined : "var(--shadow-1)", border: mine ? undefined : "1px solid var(--line)" }}>
                  {mine ? <span style={{ whiteSpace: "pre-wrap" }}>{m.text}</span> : <Markdown text={m.text} className="md-sm" />}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--faint)", marginTop: 3, textAlign: mine ? "right" : "left" }}>{clock(m.ts)}</div>
              </div>
            );
          })}
          {thinking && (
            <div style={{ alignSelf: "flex-start", padding: "10px 14px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--line)", color: "var(--muted)" }}>
              <span className="typing"><span /><span /><span /></span>
            </div>
          )}
          <div ref={end} />
        </div>
        <div style={{ padding: "12px 32px 18px", borderTop: "1px solid var(--line)" }}>
          <Composer placeholder={`Message ${ava?.name ?? "your Chief of Staff"}… e.g. “What's blocking the website?”`} disabled={s.run?.provider === "replay"} disabledReason="This is a replay; it's read-only." onSend={(text) => send({ type: "chat.send", to: "orchestrator", text })} />
        </div>
      </section>
      <aside style={{ borderLeft: "1px solid var(--line)", background: "var(--sunk)", overflowY: "auto", height: "calc(100vh - 51px)", padding: 14 }} aria-label="Milestones">
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: "4px 2px 4px" }}>Milestones</h2>
        <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 2px 10px" }}>What {ava?.name ?? "your Chief of Staff"} has reported as work lands.</p>
        {milestones.length === 0 && <p style={{ fontSize: 14, color: "var(--faint)", padding: "6px 2px" }}>Nothing yet.</p>}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {milestones.map((u) => (
            <UpdateCard key={u.id} u={u} s={s} runId={runId} compact />
          ))}
        </div>
      </aside>
    </div>
  );
}

// ───────────────────────────── Memory

const KIND_LABEL: Record<MemoryKind, string> = {
  context: "Context",
  deliverable: "Deliverables",
  decision: "Decisions",
  feedback: "Your feedback",
  result: "Results",
  note: "Notes",
};

export function MemoryPage() {
  const s = useRun((st) => st.s);
  const send = useRun((st) => st.send);
  const caughtUp = useRun((st) => st.caughtUp);
  const [kind, setKind] = useState<MemoryKind | null>(null);
  const [adding, setAdding] = useState(false);
  if (!caughtUp && !s.run) return <Loading />;
  const kinds = [...new Set(s.memory.map((m) => m.kind))];
  const list = [...s.memory].reverse().filter((m) => !kind || m.kind === kind);
  const who = (src: string) => (src === "ceo" ? "You" : src === "system" ? "System" : s.agents[src]?.name ?? src);
  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 280 }}>
          <h1 className="page-title">Session memory</h1>
          <p className="page-sub">What this company knows about your business. Every agent reads it before each step: your brief, your feedback, decisions and approved results. It stays with this session only.</p>
        </div>
        {s.run?.provider !== "replay" && (
          <button className="btn" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
            <Plus size={15} /> Add a fact
          </button>
        )}
      </div>
      {adding && (
        <div className="card" style={{ padding: 12, marginTop: 16 }}>
          <Composer
            placeholder="e.g. “We ship only within India for now.”"
            onSend={async (text) => {
              const ok = await send({ type: "memory.add", text });
              if (ok) setAdding(false);
              return ok;
            }}
          />
        </div>
      )}
      {kinds.length > 1 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 18 }} role="group" aria-label="Filter">
          <button className={`pill ${!kind ? "pill-accent" : ""}`} style={{ border: 0, cursor: "pointer" }} onClick={() => setKind(null)} aria-pressed={!kind}>All {s.memory.length}</button>
          {kinds.map((k) => (
            <button key={k} className={`pill ${kind === k ? "pill-accent" : ""}`} style={{ border: 0, cursor: "pointer" }} onClick={() => setKind(kind === k ? null : k)} aria-pressed={kind === k}>
              {KIND_LABEL[k]} {s.memory.filter((m) => m.kind === k).length}
            </button>
          ))}
        </div>
      )}
      {list.length === 0 && <Empty text="Memory fills up as you brief the team and they work." />}
      <ol style={{ listStyle: "none", padding: 0, margin: "16px 0 0", display: "grid", gap: 8 }}>
        {list.map((m) => (
          <li key={m.id} className="card" style={{ padding: "11px 14px", display: "flex", gap: 12 }}>
            <Brain size={16} color={m.source === "ceo" ? "var(--accent)" : "var(--faint)"} style={{ flex: "none", marginTop: 3 }} />
            <div style={{ minWidth: 0 }}>
              <p style={{ fontSize: 14.5, whiteSpace: "pre-wrap" }}>{m.text}</p>
              <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 3 }}>
                {KIND_LABEL[m.kind]} · {who(m.source)} · {ago(m.ts)}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ───────────────────────────── Costs

export function CostsPage() {
  const s = useRun((st) => st.s);
  const caughtUp = useRun((st) => st.caughtUp);
  if (!caughtUp && !s.run) return <Loading />;
  const engine = engineOf(s.run);
  const demo = !engine.live;
  const depts = (Object.entries(s.ledger.byDepartment) as [DepartmentId, number][]).sort((a, b) => b[1] - a[1]);
  const max = Math.max(0.0001, ...depts.map(([, v]) => v));
  const entries = [...s.ledger.entries].reverse();
  return (
    <div className="page" style={{ maxWidth: 960 }}>
      <h1 className="page-title">Costs</h1>
      <p className="page-sub">
        {demo && s.run?.provider !== "replay"
          ? "This session runs free demo agents, so nothing is billed. The numbers show what each step would roughly cost with real agents."
          : engine.note}
      </p>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 22 }}>
        <span className="num" style={{ fontSize: 34, fontWeight: 500, letterSpacing: "-0.02em" }}>{usd(s.ledger.totalUsd)}</span>
        <span style={{ color: "var(--muted)" }}>
          {engine.costWord} of a {usd(s.run?.budgetUsd ?? 0, 2)} session budget
        </span>
      </div>
      {depts.length === 0 ? (
        <Empty text="Costs appear after the first agent turn finishes." />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.2fr)", gap: 24, marginTop: 22 }} className="costs-grid">
          <section className="card" style={{ padding: "14px 16px" }} aria-label="By department">
            <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>By department</h2>
            <div style={{ display: "grid", gap: 10 }}>
              {depts.map(([d, v]) => (
                <div key={d}>
                  <div style={{ display: "flex", fontSize: 13.5 }}>
                    <span>{DEPARTMENTS[d].name}</span>
                    <span className="num" style={{ marginLeft: "auto", color: "var(--muted)" }}>{usd(v)}</span>
                  </div>
                  <div style={{ height: 8, borderRadius: 9, background: "var(--bg-2)", marginTop: 4, overflow: "hidden" }}>
                    <div style={{ width: `${(v / max) * 100}%`, height: "100%", background: DEPARTMENTS[d].color, borderRadius: 9 }} />
                  </div>
                </div>
              ))}
            </div>
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: "20px 0 10px" }}>By person</h2>
            <div style={{ display: "grid", gap: 6 }}>
              {s.agentOrder
                .map((id) => s.agents[id])
                .sort((a, b) => (s.ledger.byAgent[b.id] ?? 0) - (s.ledger.byAgent[a.id] ?? 0))
                .map((a) => (
                  <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
                    <Avatar seed={a.id + a.name} color={DEPARTMENTS[a.department].color} size={22} headset={a.id === ORCHESTRATOR_ID} />
                    {a.name} <span style={{ color: "var(--faint)" }}>{a.title}</span>
                    <span className="num" style={{ marginLeft: "auto", color: "var(--muted)" }}>{usd(s.ledger.byAgent[a.id] ?? 0)}</span>
                  </div>
                ))}
            </div>
          </section>
          <section className="card" style={{ padding: "14px 16px", overflow: "hidden" }} aria-label="Every turn">
            <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>Every turn</h2>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
              <thead>
                <tr style={{ color: "var(--faint)", textAlign: "left" }}>
                  <th style={{ fontWeight: 600, padding: "6px 4px" }}>When</th>
                  <th style={{ fontWeight: 600, padding: "6px 4px" }}>Who</th>
                  <th style={{ fontWeight: 600, padding: "6px 4px" }}>Ticket</th>
                  <th style={{ fontWeight: 600, padding: "6px 4px", textAlign: "right" }}>Time</th>
                  <th style={{ fontWeight: 600, padding: "6px 4px", textAlign: "right" }}>Cost</th>
                </tr>
              </thead>
              <tbody>
                {entries.slice(0, 60).map((e) => (
                  <tr key={e.id} style={{ borderTop: "1px solid var(--line)" }}>
                    <td className="num" style={{ padding: "6px 4px", color: "var(--faint)", fontSize: 12.5 }}>{clock(e.ts)}</td>
                    <td style={{ padding: "6px 4px" }}>{s.agents[e.agentId]?.name}</td>
                    <td className="num" style={{ padding: "6px 4px", color: "var(--muted)" }}>{e.ticketId ? s.tickets[e.ticketId]?.key : "–"}</td>
                    <td className="num" style={{ padding: "6px 4px", textAlign: "right", color: "var(--muted)" }}>{duration(e.durationMs)}</td>
                    <td className="num" style={{ padding: "6px 4px", textAlign: "right" }}>{usd(e.costUsd, 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </div>
  );
}

// ───────────────────────────── Report

export function ReportPage() {
  const s = useRun((st) => st.s);
  const runId = useRun((st) => st.runId)!;
  const caughtUp = useRun((st) => st.caughtUp);
  const [text, setText] = useState<string | null>(null);
  const art = s.reportArtifactId ? s.artifacts[s.reportArtifactId] : undefined;
  useEffect(() => {
    if (!art) return;
    fetch(fileUrl(runId, art.path))
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then(setText)
      .catch(() => setText("Couldn't load the report file."));
  }, [art, runId]);
  if (!caughtUp && !s.run) return <Loading />;
  if (!art) return <div className="page"><h1 className="page-title">Launch report</h1><Empty text="Your Chief of Staff writes this once every deliverable is approved." /></div>;
  const site = s.artifactOrder.map((id) => s.artifacts[id]).filter((a) => a.kind === "site").at(-1);
  const company = s.run?.companyName ?? "Your company";
  const author = s.agents[ORCHESTRATOR_ID]?.name ?? "your Chief of Staff";
  const body = text?.replace(/^# .*\n/, "") ?? "";
  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <h1 className="page-title">{s.run?.companyName}: launch report</h1>
      <p className="page-sub">Written by {s.agents[ORCHESTRATOR_ID]?.name ?? "your Chief of Staff"} {ago(art.createdAt)}, after every deliverable was approved.</p>
      <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        {site && (
          <a className="btn btn-primary" href={fileUrl(runId, site.path)} target="_blank" rel="noreferrer">
            <ExternalLink size={15} /> Open the website
          </a>
        )}
        <button className="btn" onClick={() => printAsPdf(`${company} - launch report`)} disabled={text === null} title="Opens the print dialog: choose “Save as PDF”">
          <FileDown size={15} /> Download PDF
        </button>
        <Link className="btn" to="../work">All deliverables</Link>
        <Link className="btn btn-ghost" to="/new">Start a new business</Link>
      </div>
      <article className="card" style={{ padding: "26px 32px", marginTop: 22 }}>
        {text === null ? <div className="skeleton" style={{ height: 200 }} /> : <Markdown text={body} />}
      </article>
      {text !== null && (
        <PrintDoc kicker="Launch report" title={company} meta={`Written by ${author} on ${longDate(art.createdAt)}, after every deliverable was approved.`}>
          <Markdown text={body} />
        </PrintDoc>
      )}
    </div>
  );
}
