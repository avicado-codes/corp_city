import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, KeyRound, LogOut, Plus, Users } from "lucide-react";
import { api, ApiError, type RunSummary } from "../lib/api";
import { login, logout, useUser } from "../lib/user";
import { Brand } from "../ui/Brand";
import { ThemeToggle } from "../ui/ThemeToggle";
import { ago, engineOf, usd } from "../lib/format";
import { PHASES, phaseStep } from "../ui/status";

export function Login() {
  const user = useUser();
  const nav = useNavigate();
  const [name, setName] = useState("");
  if (user) return <Navigate to="/sessions" replace />;
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20 }}>
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          login(name);
          nav("/sessions");
        }}
        style={{ width: "min(420px, 100%)", padding: "28px 28px 24px", boxShadow: "var(--shadow-3)" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Brand />
          <ThemeToggle />
        </div>
        <h1 style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em", marginTop: 22 }}>Log in</h1>
        <p style={{ color: "var(--muted)", marginTop: 4, fontSize: 14.5 }}>Your name keeps your sessions together on this server.</p>
        <label htmlFor="name" style={{ display: "block", fontWeight: 600, fontSize: 14, marginTop: 20 }}>Your name</label>
        <input id="name" className="field" autoFocus autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jordan Lee" style={{ marginTop: 6 }} />
        <button className="btn btn-primary btn-lg" style={{ width: "100%", marginTop: 16 }} disabled={!name.trim()}>
          Continue <ArrowRight size={17} />
        </button>
        <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 14 }}>There's no password yet. Accounts with real sign-in come later; for now, anyone using this server with the same name sees the same sessions.</p>
      </form>
    </div>
  );
}

export function Sessions() {
  const user = useUser();
  const nav = useNavigate();
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!user) return;
    api
      .runs()
      .then((r) => setRuns(r.filter((x) => !x.replayOf && x.owner === user.handle).sort((a, b) => (b.lastTs ?? "").localeCompare(a.lastTs ?? ""))))
      .catch((x) => setErr(x instanceof ApiError ? x.message : "Couldn't load your sessions."));
  }, [user]);
  if (!user) return <Navigate to="/login" replace />;
  return (
    <div style={{ minHeight: "100vh" }}>
      <header style={{ borderBottom: "1px solid var(--line)", background: "var(--panel)" }}>
        <div style={{ maxWidth: 1040, margin: "0 auto", padding: "14px 28px", display: "flex", alignItems: "center", gap: 14 }}>
          <Brand to="/" />
          <span style={{ flex: 1 }} />
          <ThemeToggle />
          <span style={{ fontSize: 14, color: "var(--muted)" }}>{user.name}</span>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              logout();
              nav("/");
            }}
          >
            <LogOut size={14} /> Log out
          </button>
        </div>
      </header>
      <main style={{ maxWidth: 1040, margin: "0 auto", padding: "34px 28px 60px" }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <h1 className="page-title">Your sessions</h1>
            <p className="page-sub">One session per business idea. Each has its own team, its own work and its own memory.</p>
          </div>
          <Link to="/new" className="btn btn-primary btn-lg">
            <Plus size={17} /> New session
          </Link>
        </div>
        {err && <p style={{ color: "var(--err)", marginTop: 20 }}>{err}</p>}
        {runs === null && !err && (
          <div style={{ display: "grid", gap: 10, marginTop: 24 }}>
            {[0, 1].map((i) => <div key={i} className="skeleton" style={{ height: 82 }} />)}
          </div>
        )}
        {runs?.length === 0 && (
          <div style={{ border: "1px dashed var(--line-2)", borderRadius: 16, padding: "40px 24px", textAlign: "center", marginTop: 26 }}>
            <p style={{ fontWeight: 650, fontSize: 17 }}>No sessions yet</p>
            <p style={{ color: "var(--muted)", marginTop: 4 }}>Describe your first business and your Chief of Staff will propose a team.</p>
            <Link to="/new" className="btn btn-primary" style={{ marginTop: 16 }}>Start your first session</Link>
          </div>
        )}
        <ul style={{ listStyle: "none", padding: 0, margin: "24px 0 0", display: "grid", gap: 10 }}>
          {runs?.map((r) => {
            const step = phaseStep(r.phase);
            const done = r.phase === "done";
            return (
              <li key={r.id}>
                <Link to={`/s/${r.id}`} className="card" style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 18px", textDecoration: "none", color: "inherit", flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <div style={{ fontWeight: 700, fontSize: 16.5 }}>{r.companyName || r.title || "Untitled business"}</div>
                    <div style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 2 }}>
                      {r.companyName && r.title ? `${r.title} · ` : ""}
                      {engineOf(r).label} · {ago(r.lastTs ?? r.createdAt)}
                    </div>
                  </div>
                  {r.needsKey && <span className="pill pill-warn"><KeyRound size={12} /> Needs your key</span>}
                  <span className={`pill ${done ? "pill-done" : step === 2 ? "pill-live" : "pill-accent"}`}>{done ? "Launched" : PHASES[step].word}</span>
                  {r.agents > 1 && <span className="pill"><Users size={12} /> {r.agents - 1}</span>}
                  {r.ticketsTotal > 0 && <span className="pill num">{r.ticketsDone}/{r.ticketsTotal} done</span>}
                  <span className="pill num">{usd(r.totalUsd)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
