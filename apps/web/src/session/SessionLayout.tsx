import { useEffect, useState } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Bell, Boxes, Brain, ClipboardList, FileCheck2, KeyRound, LayoutGrid, LogOut, MessagesSquare, Pause, Play, Plus, ReceiptText, ScrollText, Users,
} from "lucide-react";
import { ORCHESTRATOR_ID, VENDOR_LABEL } from "@corp/shared";
import { ThemeToggle } from "../ui/ThemeToggle";
import { useRun } from "../store/runStore";
import { api, ApiError } from "../lib/api";
import { logout, savedKey, useUser } from "../lib/user";
import { Brand } from "../ui/Brand";
import { PHASES, phaseStep } from "../ui/status";
import { ago, engineOf, usd } from "../lib/format";

export function SessionLayout() {
  const { runId } = useParams();
  const user = useUser();
  const open = useRun((st) => st.open);
  const closeRun = useRun((st) => st.closeRun);
  useEffect(() => {
    if (runId) open(runId);
  }, [runId, open]);
  useEffect(() => () => closeRun(), [closeRun]);
  if (!user) return <Navigate to="/login" replace />;
  return (
    <div className="shell">
      <Sidebar />
      <main style={{ minWidth: 0, display: "flex", flexDirection: "column", minHeight: "100vh" }}>
        <StatusBar />
        <KeyBanner />
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}

/** /s/:runId → the page that fits the session's phase. */
export function SessionIndex() {
  const s = useRun((st) => st.s);
  const caughtUp = useRun((st) => st.caughtUp);
  if (!caughtUp || !s.run) return <Loading />;
  const p = s.run.phase;
  return <Navigate to={p === "pitching" || p === "designing" || p === "awaiting_approval" ? "team" : "floor"} replace />;
}

export function Loading({ label = "Opening the session…" }: { label?: string }) {
  return (
    <div style={{ flex: 1, display: "grid", placeItems: "center", color: "var(--faint)", minHeight: 300 }} aria-busy="true">
      <span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}>
        <span className="typing" aria-hidden="true"><span /><span /><span /></span> {label}
      </span>
    </div>
  );
}

function Sidebar() {
  const s = useRun((st) => st.s);
  const notes = useRun((st) => st.notes);
  const readSeq = useRun((st) => st.readSeq);
  const user = useUser();
  const nav = useNavigate();
  const unread = notes.filter((n) => n.seq > readSeq).length;
  const working = s.agentOrder.filter((id) => s.agents[id].status === "working" || s.agents[id].status === "reviewing").length;
  const tickets = s.ticketOrder.map((id) => s.tickets[id]).filter((t) => t.kind === "work" && t.status !== "cancelled");
  const arts = new Set(s.artifactOrder.map((id) => s.artifacts[id]).map((a) => `${a.ticketId}:${a.path}`)).size;
  const hired = s.run?.phase && !["pitching", "designing", "awaiting_approval"].includes(s.run.phase);
  const title = s.run?.companyName || s.run?.title || "New session";

  const items: { to: string; label: string; icon: typeof Users; count?: string | number; badge?: number; disabled?: boolean }[] = [
    { to: "team", label: "Team", icon: Users, count: hired ? s.agentOrder.length - 1 : s.proposal.roles.length || undefined },
    { to: "floor", label: "Floor", icon: LayoutGrid, count: working ? `${working} live` : undefined },
    { to: "chief", label: s.agents[ORCHESTRATOR_ID]?.name ? `${s.agents[ORCHESTRATOR_ID].name}, Chief of Staff` : "Chief of Staff", icon: MessagesSquare, badge: unread },
    { to: "work", label: "Deliverables", icon: FileCheck2, count: arts || undefined },
    { to: "board", label: "Board", icon: ClipboardList, count: tickets.length ? `${tickets.filter((t) => t.status === "done").length}/${tickets.length}` : undefined },
    { to: "memory", label: "Memory", icon: Brain, count: s.memory.length || undefined },
    { to: "costs", label: "Costs", icon: ReceiptText },
    { to: "report", label: "Launch report", icon: ScrollText, disabled: !s.reportArtifactId },
  ];

  return (
    <aside className="side" aria-label="Session">
      <div style={{ padding: "18px 16px 14px" }}>
        <span className="hide-collapsed"><Brand to="/sessions" /></span>
        <span className="show-collapsed"><Brand to="/sessions" compact /></span>
      </div>
      <div className="hide-collapsed" style={{ padding: "4px 16px 14px", borderBottom: "1px solid var(--line)" }}>
        <div style={{ fontWeight: 700, fontSize: 15.5, lineHeight: 1.25, overflowWrap: "anywhere" }}>{title}</div>
        <div style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 3 }}>
          {engineOf(s.run).label} · started {ago(s.run?.createdAt)}
        </div>
      </div>
      <nav style={{ padding: 10, display: "flex", flexDirection: "column", gap: 2, flex: 1, overflowY: "auto" }}>
        {items.map((it) =>
          it.disabled ? (
            <span key={it.to} className="navlink" aria-disabled="true" style={{ opacity: 0.45, cursor: "not-allowed" }} title="Ready when the work is done">
              <it.icon size={17} /> <span className="hide-collapsed">{it.label}</span>
            </span>
          ) : (
            <NavLink key={it.to} to={it.to} className="navlink" title={it.label}>
              <it.icon size={17} />
              <span className="hide-collapsed" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.label}</span>
              {it.badge ? (
                <span className="num" style={{ marginLeft: "auto", minWidth: 20, height: 20, borderRadius: 99, background: "var(--accent)", color: "var(--accent-ink)", fontSize: 11.5, display: "grid", placeItems: "center", padding: "0 6px" }}>
                  {it.badge}
                </span>
              ) : it.count !== undefined ? (
                <span className="count">{it.count}</span>
              ) : null}
            </NavLink>
          ),
        )}
      </nav>
      <div style={{ padding: 10, borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 2 }}>
        <NavLink to="/sessions" end className="navlink" title="All sessions">
          <Boxes size={17} /> <span className="hide-collapsed">All sessions</span>
        </NavLink>
        <NavLink to="/new" className="navlink" title="New session">
          <Plus size={17} /> <span className="hide-collapsed">New session</span>
        </NavLink>
        <button
          className="navlink"
          onClick={() => {
            logout();
            nav("/");
          }}
          style={{ border: 0, background: "none", cursor: "pointer", font: "inherit", width: "100%" }}
          title="Log out"
        >
          <LogOut size={17} /> <span className="hide-collapsed" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>Log out {user?.name}</span>
        </button>
      </div>
    </aside>
  );
}

function StatusBar() {
  const s = useRun((st) => st.s);
  const conn = useRun((st) => st.conn);
  const send = useRun((st) => st.send);
  const [paused, setPaused] = useState(false);
  const step = phaseStep(s.run?.phase);
  const working = s.agentOrder.filter((id) => ["working", "reviewing", "messaging"].includes(s.agents[id].status)).length;
  const engine = engineOf(s.run);
  const replay = s.run?.provider === "replay";
  return (
    <header style={{ display: "flex", alignItems: "center", gap: 16, padding: "10px 24px", borderBottom: "1px solid var(--line)", background: "color-mix(in oklab, var(--bg) 70%, var(--panel))", position: "sticky", top: 0, zIndex: 20, flexWrap: "wrap" }}>
      <ol aria-label="Progress" style={{ display: "flex", alignItems: "center", gap: 6, listStyle: "none", margin: 0, padding: 0 }}>
        {PHASES.map((p, i) => {
          const state = i < step || (i === 3 && s.run?.phase === "done") ? "done" : i === step ? "now" : "next";
          return (
            <li key={p.id} style={{ display: "flex", alignItems: "center", gap: 6 }} aria-current={state === "now" ? "step" : undefined}>
              <span
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6, height: 26, padding: "0 10px", borderRadius: 99, fontSize: 13, fontWeight: 600,
                  background: state === "now" ? "var(--accent-soft)" : "transparent",
                  color: state === "now" ? "var(--accent)" : state === "done" ? "var(--done-ink)" : "var(--faint)",
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: 9, background: state === "done" ? "var(--done)" : state === "now" ? "var(--accent)" : "var(--line-2)" }} />
                {p.word}
              </span>
              {i < PHASES.length - 1 && <span aria-hidden="true" style={{ width: 14, height: 1, background: "var(--line-2)" }} />}
            </li>
          );
        })}
      </ol>
      <span style={{ flex: 1 }} />
      {working > 0 && (
        <span className="pill pill-live">
          <span className="dot dot-live" /> {working} working now
        </span>
      )}
      <span className="pill" title={engine.note}>
        <span className="num">{usd(s.ledger.totalUsd)}</span> {engine.costWord === "API-equivalent" ? "API-equiv." : engine.costWord}
      </span>
      {conn !== "live" && conn !== "idle" && <span className="pill pill-warn">{conn === "offline" ? "Reconnecting…" : "Connecting…"}</span>}
      {!replay && s.run?.phase === "working" && (
        <button
          className="btn btn-sm"
          onClick={async () => {
            if (await send({ type: paused ? "run.resume" : "run.pause" })) setPaused(!paused);
          }}
          title={paused ? "Let agents pick up new work again" : "Agents finish their current step, then wait"}
        >
          {paused ? <Play size={14} /> : <Pause size={14} />} {paused ? "Resume" : "Pause"}
        </button>
      )}
      <ThemeToggle />
      <Bell3 />
    </header>
  );
}

function Bell3() {
  const notes = useRun((st) => st.notes);
  const readSeq = useRun((st) => st.readSeq);
  const s = useRun((st) => st.s);
  const markRead = useRun((st) => st.markRead);
  const nav = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
  }, [loc.pathname]);
  const unread = notes.filter((n) => n.seq > readSeq).length;
  return (
    <div style={{ position: "relative" }}>
      <button
        className="btn btn-sm btn-ghost"
        aria-label={`Notifications${unread ? `, ${unread} new` : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ width: 34, padding: 0, position: "relative" }}
      >
        <Bell size={17} />
        {unread > 0 && <span style={{ position: "absolute", top: 4, right: 5, width: 8, height: 8, borderRadius: 9, background: "var(--accent)", boxShadow: "0 0 0 2px var(--bg)" }} />}
      </button>
      {open && (
        <div className="card" role="dialog" aria-label="Notifications" style={{ position: "absolute", right: 0, top: 40, width: 360, maxHeight: 420, overflowY: "auto", boxShadow: "var(--shadow-3)", zIndex: 30 }}>
          <div style={{ display: "flex", alignItems: "center", padding: "12px 14px 8px" }}>
            <strong style={{ fontSize: 14 }}>From your team</strong>
            <span style={{ flex: 1 }} />
            {unread > 0 && (
              <button className="btn btn-sm btn-ghost" onClick={markRead}>
                Mark all read
              </button>
            )}
          </div>
          {notes.length === 0 && <p style={{ padding: "4px 14px 16px", color: "var(--faint)", fontSize: 14 }}>Your Chief of Staff will post milestones and questions here.</p>}
          {[...notes].reverse().slice(0, 30).map((n) => (
            <button
              key={n.id}
              onClick={() => {
                if (n.href) nav(n.href);
                setOpen(false);
              }}
              style={{ all: "unset", cursor: "pointer", display: "block", padding: "9px 14px", borderTop: "1px solid var(--line)", background: n.seq > readSeq ? "var(--accent-soft)" : undefined, width: "100%", boxSizing: "border-box" }}
            >
              <div style={{ fontSize: 12.5, color: "var(--faint)" }}>
                {s.agents[n.from]?.name ?? "Team"} · {ago(n.ts)}
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.4, marginTop: 2 }}>{n.text.length > 180 ? n.text.slice(0, 178) + "…" : n.text}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** API keys never touch disk on the server, so after a restart a live session asks for it again. */
function KeyBanner() {
  const needsKey = useRun((st) => st.needsKey);
  const vendor = useRun((st) => st.s.run?.llm?.vendor);
  const finished = useRun((st) => st.s.run?.phase === "done");
  const runId = useRun((st) => st.runId);
  const setNeedsKey = useRun((st) => st.setNeedsKey);
  const toast = useRun((st) => st.toast);
  const [key, setKey] = useState(savedKey());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!needsKey || !runId) return null;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          await api.setKey(runId, key.trim());
          setNeedsKey(false);
          toast("Key accepted. Your team is back at work.", "ok");
        } catch (x) {
          setErr(x instanceof ApiError ? x.message : "That didn't work. Try again.");
        } finally {
          setBusy(false);
        }
      }}
      style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 24px", background: "var(--warn-soft)", borderBottom: "1px solid var(--warn-line)", flexWrap: "wrap" }}
    >
      <KeyRound size={18} color="var(--warn)" />
      <p style={{ fontSize: 14, flex: "1 1 320px" }}>
        {finished ? (
          <><strong>Your request is waiting for your key.</strong> The server restarted, and API keys are never saved to disk. Enter your key so the team can pick it up.</>
        ) : (
          <><strong>Your team is paused.</strong> The server restarted, and API keys are never saved to disk. Enter your key to continue.</>
        )}
        {err && <span style={{ color: "var(--err)", display: "block" }}>{err}</span>}
      </p>
      <input className="field" type="password" autoComplete="off" placeholder={vendor ? `Your ${VENDOR_LABEL[vendor]} key` : "Your API key"} value={key} onChange={(e) => setKey(e.target.value)} style={{ width: 280, height: 36, padding: "0 12px" }} aria-label="API key" />
      <button className="btn btn-primary btn-sm" disabled={busy || !key.trim()} style={{ height: 36 }}>
        {busy ? "Checking…" : "Continue"}
      </button>
    </form>
  );
}
