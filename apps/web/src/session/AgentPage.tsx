import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Activity, ArrowLeft, CircleStop, ClipboardList, MessageSquareText, RotateCcw } from "lucide-react";
import { DEPARTMENTS, ORCHESTRATOR_ID, ROLES_BY_ID, type AgentUpdate, type RunState } from "@corp/shared";
import { useRun } from "../store/runStore";
import { Avatar } from "../ui/Avatar";
import { Composer } from "../ui/Composer";
import { KIND_ICON } from "../ui/ArtifactContent";
import { AGENT_STATUS, TICKET_STATUS, isLiveStatus } from "../ui/status";
import { toolIcon } from "../lib/icons";
import { ago, clock, usd } from "../lib/format";
import { UpdateCard } from "./UpdateCard";
import { Loading } from "./SessionLayout";

export function AgentPage() {
  const { agentId } = useParams();
  const [params, setParams] = useSearchParams();
  const s = useRun((st) => st.s);
  const runId = useRun((st) => st.runId)!;
  const caughtUp = useRun((st) => st.caughtUp);
  const send = useRun((st) => st.send);
  const a = agentId ? s.agents[agentId] : undefined;
  const focusId = params.get("update");
  const [redoFor, setRedoFor] = useState<string | null>(params.get("redo") ? focusId : null);
  useEffect(() => {
    setRedoFor(params.get("redo") ? params.get("update") : null);
  }, [params]);

  const updates = useMemo(() => s.updates.filter((u) => u.agentId === agentId).reverse(), [s.updates, agentId]);
  useEffect(() => {
    if (!focusId) return;
    const el = document.getElementById(`upd-${focusId}`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focusId, updates.length]);

  if (!caughtUp && !a) return <Loading />;
  if (agentId === ORCHESTRATOR_ID) return <Navigate to="../chief" replace />;
  if (!a) return <div className="page"><p>That agent isn't on this team.</p><Link to="../floor">Back to the floor</Link></div>;

  const live = isLiveStatus(a.status);
  const st = AGENT_STATUS[a.status];
  const current = a.currentTicketId ? s.tickets[a.currentTicketId] : undefined;
  const manager = a.reportsTo ? s.agents[a.reportsTo] : undefined;
  const replay = s.run?.provider === "replay";
  const tickets = s.ticketOrder.map((id) => s.tickets[id]).filter((t) => t.ownerId === a.id);
  const role = ROLES_BY_ID[a.roleId];

  return (
    <div className="page" style={{ maxWidth: 1240 }}>
      <Link to="../floor" className="btn btn-ghost btn-sm" style={{ marginLeft: -10, marginBottom: 12 }}>
        <ArrowLeft size={15} /> Floor
      </Link>
      <header style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        <Avatar seed={a.id + a.name} color={DEPARTMENTS[a.department].color} size={64} label={a.name} />
        <div style={{ flex: 1, minWidth: 240 }}>
          <h1 className="page-title">{a.name}</h1>
          <p style={{ color: "var(--muted)", marginTop: 2 }}>
            {a.title} · {DEPARTMENTS[a.department].name}
            {manager && (
              <>
                {" "}· reports to <Link to={manager.id === ORCHESTRATOR_ID ? "../chief" : `../agents/${manager.id}`}>{manager.name}</Link>
              </>
            )}
          </p>
        </div>
        <span className={`pill ${st.tone === "live" ? "pill-live" : st.tone === "err" ? "pill-err" : ""}`}>
          {live ? <span className="dot dot-live" /> : <span className="dot" />} {st.word}
          {live && a.activity && <span style={{ fontWeight: 400 }}>· {a.activity}</span>}
        </span>
        <span className="pill num">{usd(a.spentUsd)}</span>
        {live && !replay && (
          <button className="btn btn-sm btn-danger" onClick={() => void send({ type: "agent.interrupt", agentId: a.id })} title="Stops this turn; the ticket goes back in the queue">
            <CircleStop size={14} /> Stop
          </button>
        )}
      </header>
      {(a.customMandate || role?.mandate) && <p className="page-sub" style={{ marginTop: 12 }}>{a.customMandate ?? role?.mandate}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.25fr) minmax(320px, 1fr)", gap: 24, marginTop: 24, alignItems: "start" }} className="agent-grid">
        <section aria-label="Updates">
          <SectionTitle icon={<Activity size={16} />} title="Updates" sub="What they did, minute by minute. Ask for changes on any update tied to a ticket." />
          {updates.length === 0 && <p style={{ color: "var(--faint)", fontSize: 14 }}>No updates yet. They post one about every minute while working.</p>}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {updates.map((u) => (
              <div key={u.id}>
                <UpdateCard
                  u={u}
                  s={s}
                  runId={runId}
                  highlighted={u.id === focusId}
                  onLike={!replay ? () => void send({ type: "update.respond", updateId: u.id, verdict: "liked" }) : undefined}
                  onRedo={!replay && u.ticketId ? () => setRedoFor(u.id) : undefined}
                />
                {redoFor === u.id && !u.response && (
                  <RedoBox
                    u={u}
                    s={s}
                    onCancel={() => {
                      setRedoFor(null);
                      params.delete("redo");
                      setParams(params, { replace: true });
                    }}
                    onSend={async (text) => {
                      const ok = await send({ type: "update.respond", updateId: u.id, verdict: "redo", text });
                      if (ok) setRedoFor(null);
                      return ok;
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        </section>

        <div style={{ display: "flex", flexDirection: "column", gap: 24, position: "sticky", top: 70 }}>
          <Conversation agentId={a.id} name={a.name} disabled={replay} />
          <section aria-label="Their work">
            <SectionTitle icon={<ClipboardList size={16} />} title="Their tickets" />
            {tickets.length === 0 && <p style={{ color: "var(--faint)", fontSize: 14 }}>No tickets yet.</p>}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {tickets.map((t) => {
                const arts = s.artifactOrder.map((id) => s.artifacts[id]).filter((x) => x.ticketId === t.id && x.version === t.revision + 1);
                return (
                  <div key={t.id} className="card" style={{ padding: "10px 12px", boxShadow: t.id === current?.id ? "0 0 0 1.5px var(--live), var(--shadow-1)" : undefined }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <span className="num" style={{ fontSize: 12.5, color: "var(--faint)" }}>{t.key}</span>
                      <span style={{ fontWeight: 600, fontSize: 14, flex: 1 }}>{t.title}</span>
                      <span className={`pill ${TICKET_STATUS[t.status].pill}`}>{TICKET_STATUS[t.status].word}</span>
                    </div>
                    {t.feedback && t.status !== "done" && <p style={{ fontSize: 13, color: "var(--warn)", marginTop: 5 }}>Feedback: “{t.feedback}”</p>}
                    {arts.length > 0 && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                        {arts.map((x) => {
                          const Icon = KIND_ICON[x.kind];
                          return (
                            <Link key={x.id} to={`../work/${x.id}`} className="pill pill-accent" style={{ textDecoration: "none" }}>
                              <Icon size={13} /> {x.title} <span className="num">v{x.version}</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
          <LiveActivity s={s} agentId={a.id} />
        </div>
      </div>
    </div>
  );
}

function SectionTitle({ icon, title, sub }: { icon: React.ReactNode; title: string; sub?: string }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <h2 style={{ fontSize: 16.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ color: "var(--faint)", display: "inline-flex" }}>{icon}</span> {title}
      </h2>
      {sub && <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 2 }}>{sub}</p>}
    </div>
  );
}

function RedoBox({ u, s, onSend, onCancel }: { u: AgentUpdate; s: RunState; onSend: (t: string) => Promise<boolean>; onCancel: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  const a = s.agents[u.agentId];
  const t = u.ticketId ? s.tickets[u.ticketId] : undefined;
  const what =
    !t ? "They'll get your note as a message."
    : t.status === "in_progress" ? `${a?.name} finishes this pass, then redoes ${t.key} with your change.`
    : t.status === "in_review" || t.status === "done" ? `${t.key} goes back to ${a?.name} with your notes${t.status === "done" ? ", and anything that used it is refreshed after" : ""}.`
    : `${a?.name} will work your change into ${t.key}.`;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        setBusy(true);
        const ok = await onSend(text.trim());
        setBusy(false);
        if (ok) setText("");
      }}
      className="card"
      style={{ marginTop: 6, padding: 12, background: "var(--accent-soft)", borderColor: "var(--accent-line)" }}
    >
      <label htmlFor={`redo-${u.id}`} style={{ fontWeight: 650, fontSize: 14 }}>What should {a?.name ?? "they"} change?</label>
      <textarea
        id={`redo-${u.id}`}
        ref={ref}
        className="field"
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. “Keep the hero line, but make the tagline about gifting.”"
        style={{ marginTop: 6 }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.currentTarget.form as HTMLFormElement).requestSubmit();
          if (e.key === "Escape") onCancel();
        }}
      />
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <p style={{ fontSize: 13, color: "var(--muted)", flex: 1, minWidth: 200 }}>{what}</p>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>Cancel</button>
        <button className="btn btn-sm btn-primary" disabled={!text.trim() || busy}>
          <RotateCcw size={14} /> {busy ? "Sending…" : "Send for redo"}
        </button>
      </div>
    </form>
  );
}

function Conversation({ agentId, name, disabled }: { agentId: string; name: string; disabled: boolean }) {
  const s = useRun((st) => st.s);
  const send = useRun((st) => st.send);
  const list = s.messages.filter((m) => m.threadId === agentId);
  const a = s.agents[agentId];
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [list.length]);
  const typing = a?.status === "messaging";
  return (
    <section aria-label={`Conversation with ${name}`}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <h2 style={{ fontSize: 16.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
          <MessageSquareText size={16} color="var(--faint)" /> Talk to {name}
        </h2>
        {!disabled && (
          <button className="btn btn-sm" onClick={() => void send({ type: "agent.request_status", agentId })}>
            Ask for status
          </button>
        )}
      </div>
      <div className="card" style={{ padding: 12 }}>
        <div style={{ maxHeight: 340, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, paddingBottom: 4 }}>
          {list.length === 0 && <p style={{ color: "var(--faint)", fontSize: 14, padding: "6px 2px" }}>Message {name} directly. If they're mid-task, they reply as soon as the current step ends.</p>}
          {list.map((m) => {
            const mine = m.from === "ceo";
            return (
              <div key={m.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "88%" }}>
                <div style={{ padding: "8px 11px", borderRadius: 12, fontSize: 14, lineHeight: 1.45, background: mine ? "var(--accent)" : "var(--bg-2)", color: mine ? "var(--accent-ink)" : "var(--text)", whiteSpace: "pre-wrap" }}>
                  {m.text}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--faint)", marginTop: 2, textAlign: mine ? "right" : "left" }}>{clock(m.ts)}</div>
              </div>
            );
          })}
          {typing && (
            <div style={{ alignSelf: "flex-start", padding: "8px 11px", borderRadius: 12, background: "var(--bg-2)", color: "var(--muted)" }} aria-label={`${name} is replying`}>
              <span className="typing"><span /><span /><span /></span>
            </div>
          )}
          <div ref={end} />
        </div>
        <div style={{ marginTop: 8 }}>
          <Composer
            placeholder={`Message ${name}…`}
            disabled={disabled}
            disabledReason="This is a replay; it's read-only."
            onSend={(text) => send({ type: "chat.send", to: agentId, text })}
          />
        </div>
      </div>
    </section>
  );
}

function LiveActivity({ s, agentId }: { s: RunState; agentId: string }) {
  const items = (s.transcripts[agentId] ?? []).filter((x) => x.kind === "tool").slice(-6).reverse();
  if (!items.length) return null;
  return (
    <section aria-label="Recent steps">
      <h2 style={{ fontSize: 14, fontWeight: 650, color: "var(--muted)", marginBottom: 6 }}>Recent steps</h2>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 }}>
        {items.map((x, i) => {
          if (x.kind !== "tool") return null;
          const Icon = toolIcon(x.tool);
          return (
            <li key={i} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: x.ok === false ? "var(--err)" : "var(--muted)" }}>
              <Icon size={13} style={{ flex: "none" }} /> <span style={{ flex: 1 }}>{x.label}</span>
              <span className="num" style={{ fontSize: 11.5, color: "var(--faint)" }}>{ago(x.ts)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
