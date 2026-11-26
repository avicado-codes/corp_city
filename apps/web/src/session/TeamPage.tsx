import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { FileText, Image as ImageIcon, Plus, Undo2, UserCheck, X } from "lucide-react";
import { DELIVERABLES_BY_ID, DEPARTMENTS, ORCHESTRATOR_ID, ROLE_CATALOG, ROLES_BY_ID, type ProposedRole } from "@corp/shared";
import { useRun } from "../store/runStore";
import { Avatar } from "../ui/Avatar";
import { Composer } from "../ui/Composer";
import { Markdown } from "../ui/Markdown";
import { fileUrl } from "../lib/api";
import { clock } from "../lib/format";
import { Loading } from "./SessionLayout";

export function TeamPage() {
  const s = useRun((st) => st.s);
  const runId = useRun((st) => st.runId)!;
  const caughtUp = useRun((st) => st.caughtUp);
  const send = useRun((st) => st.send);
  const nav = useNavigate();
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const phase = s.run?.phase;
  const approved = phase && !["pitching", "designing", "awaiting_approval"].includes(phase);
  const ava = s.agents[ORCHESTRATOR_ID];

  if (!caughtUp && !s.run) return <Loading />;

  const roles: (ProposedRole & { added?: boolean })[] = [
    ...s.proposal.roles,
    ...added.map((id) => ({ roleId: id, title: ROLES_BY_ID[id].title, department: ROLES_BY_ID[id].department, reason: "Added by you", reportsTo: null, added: true })),
  ];
  const keep = roles.filter((r) => !removed.includes(r.roleId));
  const thinking = ava && (ava.status === "working" || ava.status === "messaging");
  const lastAva = [...s.messages].reverse().find((m) => m.threadId === "orchestrator" && m.from === ORCHESTRATOR_ID);
  const asking = phase === "pitching" && !thinking && lastAva && /\?\s*$/.test(lastAva.text);

  const approve = async () => {
    setBusy(true);
    const ok = await send({ type: "org.approve", removeRoles: removed.filter((r) => !added.includes(r)), addRoles: added.filter((r) => !removed.includes(r)) });
    setBusy(false);
    if (ok) nav(`/s/${runId}/floor`);
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 380px", flex: 1, minHeight: 0 }} className="team-grid">
      <div className="page" style={{ maxWidth: 940, paddingBottom: 120 }}>
        <h1 className="page-title">
          {approved ? `Your team at ${s.run?.companyName}` : s.proposal.ready ? `Meet your team for ${s.proposal.companyName}` : "Your Chief of Staff is building the team"}
        </h1>
        <p className="page-sub">
          {approved
            ? "Approved. Everyone below is on the floor now."
            : s.proposal.ready
              ? "Each role was picked for something in your brief. Remove anyone you don't need, add a role, then approve to start the work."
              : `${ava?.name ?? "Ava"} is reading your brief and proposing roles one by one, each with a reason.`}
        </p>

        <Brief />

        <section style={{ marginTop: 28 }} aria-label="Team structure">
          <TierLabel>You</TierLabel>
          <Person name="You" title="CEO" color="var(--accent)" note="You approve the team, review work and can step in at any point." />
          <Connector />
          <TierLabel>Reports to you</TierLabel>
          {ava && <Person name={ava.name} title="Chief of Staff" color={DEPARTMENTS.exec.color} seed={ava.id + ava.name} headset note={thinking ? ava.activity || "Thinking…" : "Hires the team, plans the work, keeps you posted."} live={!!thinking} />}
          {approved ? <HiredTree /> : <ProposedTree roles={roles} removed={removed} onToggle={(id) => setRemoved((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]))} thinking={!!thinking} />}
        </section>
      </div>

      <ChiefThread asking={!!asking} />

      {!approved && (
        <div
          style={{
            position: "fixed", left: "var(--side-w, 232px)", right: 380, bottom: 0, zIndex: 15, padding: "14px 36px",
            background: "color-mix(in oklab, var(--bg) 90%, var(--panel))", borderTop: "1px solid var(--line)", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
          }}
          className="approve-bar"
        >
          <div style={{ position: "relative" }}>
            <button className="btn" onClick={() => setAdding((x) => !x)} disabled={!s.proposal.ready} aria-expanded={adding}>
              <Plus size={15} /> Add a role
            </button>
            {adding && (
              <AddRole
                exclude={roles.map((r) => r.roleId)}
                onPick={(id) => {
                  setAdded((a) => [...a, id]);
                  setAdding(false);
                }}
                onClose={() => setAdding(false)}
              />
            )}
          </div>
          <p style={{ flex: 1, fontSize: 14, color: "var(--muted)", minWidth: 200 }}>
            {s.proposal.ready ? (
              <>
                <strong style={{ color: "var(--text)" }}>{keep.length} hires</strong>
                {removed.length ? `, ${removed.length} removed` : ""}. Work starts as soon as you approve.
              </>
            ) : (
              "Approve unlocks when the proposal is ready."
            )}
          </p>
          <button className="btn btn-primary btn-lg" onClick={approve} disabled={!s.proposal.ready || phase !== "awaiting_approval" || busy || keep.length === 0 || s.run?.provider === "replay"}>
            <UserCheck size={17} /> {busy ? "Hiring…" : `Approve ${keep.length || ""} and start work`}
          </button>
        </div>
      )}
    </div>
  );
}

function Brief() {
  const s = useRun((st) => st.s);
  const runId = useRun((st) => st.runId)!;
  const [open, setOpen] = useState(false);
  const pitch = s.run?.pitch ?? "";
  const deliverables = s.run?.deliverables ?? [];
  return (
    <section className="card" style={{ marginTop: 20, padding: "14px 16px" }} aria-label="Your brief">
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        <h2 style={{ fontSize: 15, fontWeight: 700 }}>Your brief</h2>
        {pitch.length > 260 && (
          <button className="btn btn-ghost btn-sm" onClick={() => setOpen((o) => !o)} style={{ marginLeft: "auto" }}>
            {open ? "Show less" : "Show all"}
          </button>
        )}
      </div>
      <p style={{ fontSize: 14.5, color: "var(--muted)", marginTop: 6, whiteSpace: "pre-wrap" }}>{open || pitch.length <= 260 ? pitch : pitch.slice(0, 250).trimEnd() + "…"}</p>
      {(deliverables.length > 0 || s.uploads.length > 0) && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
          {deliverables.map((d) => (
            <span key={d} className="pill pill-accent">{DELIVERABLES_BY_ID[d]?.label ?? d}</span>
          ))}
          {s.uploads.map((u) => (
            <a key={u.id} className="pill" href={fileUrl(runId, u.path)} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
              {(u.kind ?? "image") === "image" ? <ImageIcon size={12} /> : <FileText size={12} />} {u.originalName}
            </a>
          ))}
        </div>
      )}
    </section>
  );
}

function TierLabel({ children }: { children: React.ReactNode }) {
  return <div className="label" style={{ margin: "4px 0 8px" }}>{children}</div>;
}

function Connector() {
  return <div aria-hidden="true" style={{ width: 1, height: 18, background: "var(--accent)", opacity: 0.5, margin: "4px 0 6px 26px" }} />;
}

function Person({ name, title, color, seed, note, headset, live }: { name: string; title: string; color: string; seed?: string; note: string; headset?: boolean; live?: boolean }) {
  return (
    <div className="card" style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px 14px", maxWidth: 520 }}>
      {seed ? <Avatar seed={seed} color={color} size={40} headset={headset} /> : <span style={{ width: 40, height: 40, borderRadius: 99, background: "var(--accent-soft)", color: "var(--accent)", display: "grid", placeItems: "center", fontWeight: 700 }}>You</span>}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 650 }}>
          {name} <span style={{ color: "var(--muted)", fontWeight: 500 }}>· {title}</span>
        </div>
        <div style={{ fontSize: 13.5, color: live ? "var(--live-ink)" : "var(--muted)", display: "flex", gap: 6, alignItems: "center" }}>
          {live && <span className="dot dot-live" />} {note}
        </div>
      </div>
    </div>
  );
}

function ProposedTree({ roles, removed, onToggle, thinking }: { roles: (ProposedRole & { added?: boolean })[]; removed: string[]; onToggle: (id: string) => void; thinking: boolean }) {
  const groups = useMemo(() => {
    const top = roles.filter((r) => !r.reportsTo || !roles.some((x) => x.roleId === r.reportsTo));
    return top.map((r) => ({ r, kids: roles.filter((k) => k.reportsTo === r.roleId) }));
  }, [roles]);
  return (
    <div style={{ marginLeft: 26, borderLeft: "1px solid color-mix(in oklab, var(--accent) 45%, transparent)", paddingLeft: 20, marginTop: 6 }}>
      <div style={{ paddingTop: 10 }}>
        <TierLabel>Reports to your Chief of Staff</TierLabel>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10 }}>
        <AnimatePresence initial={false}>
          {groups.map(({ r, kids }) => (
            <motion.div key={r.roleId} layout initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <RoleCard r={r} removed={removed.includes(r.roleId)} onToggle={() => onToggle(r.roleId)} />
              {kids.map((k) => (
                <div key={k.roleId} style={{ marginLeft: 16, paddingLeft: 12, borderLeft: "1px solid color-mix(in oklab, var(--accent) 45%, transparent)" }}>
                  <RoleCard r={k} removed={removed.includes(k.roleId)} onToggle={() => onToggle(k.roleId)} />
                </div>
              ))}
            </motion.div>
          ))}
        </AnimatePresence>
        {thinking && (
          <div className="card" style={{ padding: 14, borderStyle: "dashed", boxShadow: "none", background: "transparent", color: "var(--faint)", display: "flex", alignItems: "center", gap: 8, minHeight: 80 }}>
            <span className="typing" aria-hidden="true"><span /><span /><span /></span> Considering the next role…
          </div>
        )}
      </div>
    </div>
  );
}

function RoleCard({ r, removed, onToggle }: { r: ProposedRole & { added?: boolean }; removed: boolean; onToggle: () => void }) {
  const dept = DEPARTMENTS[r.department];
  const tmpl = ROLES_BY_ID[r.roleId];
  return (
    <div className="card" style={{ padding: "12px 14px", opacity: removed ? 0.55 : 1, transition: "opacity 200ms" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 9, height: 9, borderRadius: 3, background: dept.color, flex: "none" }} />
        <strong style={{ fontSize: 15, textDecoration: removed ? "line-through" : undefined }}>{r.title}</strong>
        <span style={{ fontSize: 12.5, color: "var(--faint)" }}>{dept.name}</span>
        <button className="btn btn-ghost btn-sm" onClick={onToggle} style={{ marginLeft: "auto", width: 30, padding: 0 }} aria-label={removed ? `Keep ${r.title}` : `Remove ${r.title}`} title={removed ? "Keep" : "Remove"}>
          {removed ? <Undo2 size={15} /> : <X size={15} />}
        </button>
      </div>
      <p style={{ fontSize: 14, marginTop: 6, color: r.added ? "var(--accent)" : "var(--text)" }}>{r.reason}</p>
      {tmpl?.deliverables?.length ? <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 6 }}>Delivers: {tmpl.deliverables.join(", ")}</p> : null}
    </div>
  );
}

function HiredTree() {
  const s = useRun((st) => st.s);
  const runId = useRun((st) => st.runId)!;
  const agents = s.agentOrder.map((id) => s.agents[id]).filter((a) => a.id !== ORCHESTRATOR_ID);
  const top = agents.filter((a) => !a.reportsTo || a.reportsTo === ORCHESTRATOR_ID || !s.agents[a.reportsTo]);
  return (
    <div style={{ marginLeft: 26, borderLeft: "1px solid color-mix(in oklab, var(--accent) 45%, transparent)", paddingLeft: 20, marginTop: 6 }}>
      <div style={{ paddingTop: 10 }}>
        <TierLabel>Reports to your Chief of Staff</TierLabel>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 10 }}>
        {top.map((a) => (
          <div key={a.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <HiredCard id={a.id} runId={runId} />
            {agents
              .filter((k) => k.reportsTo === a.id)
              .map((k) => (
                <div key={k.id} style={{ marginLeft: 16, paddingLeft: 12, borderLeft: "1px solid color-mix(in oklab, var(--accent) 45%, transparent)" }}>
                  <HiredCard id={k.id} runId={runId} />
                </div>
              ))}
          </div>
        ))}
      </div>
      <Link to={`/s/${runId}/floor`} className="btn btn-primary" style={{ marginTop: 18 }}>Go to the floor</Link>
    </div>
  );
}

function HiredCard({ id, runId }: { id: string; runId: string }) {
  const a = useRun((st) => st.s.agents[id]);
  return (
    <Link to={`/s/${runId}/agents/${id}`} className="card" style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", textDecoration: "none", color: "inherit" }}>
      <Avatar seed={a.id + a.name} color={DEPARTMENTS[a.department].color} size={34} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 650, fontSize: 14.5 }}>{a.name}</div>
        <div style={{ fontSize: 13, color: "var(--muted)" }}>{a.title}</div>
      </div>
    </Link>
  );
}

function AddRole({ exclude, onPick, onClose }: { exclude: string[]; onPick: (id: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", off);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", off);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);
  const options = ROLE_CATALOG.filter((r) => r.id !== "orchestrator" && !exclude.includes(r.id));
  return (
    <div ref={ref} className="card" role="menu" style={{ position: "absolute", bottom: 46, left: 0, width: 320, maxHeight: 360, overflowY: "auto", boxShadow: "var(--shadow-3)", padding: 6 }}>
      {options.map((r) => (
        <button key={r.id} role="menuitem" onClick={() => onPick(r.id)} style={{ all: "unset", display: "block", width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 8, cursor: "pointer" }} className="menu-item">
          <div style={{ fontWeight: 600, fontSize: 14, display: "flex", alignItems: "center", gap: 7 }}>
            <span style={{ width: 8, height: 8, borderRadius: 3, background: DEPARTMENTS[r.department].color }} /> {r.title}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 1 }}>{r.mandate.length > 90 ? r.mandate.slice(0, 88) + "…" : r.mandate}</div>
        </button>
      ))}
    </div>
  );
}

/** The conversation with the Chief of Staff while the team takes shape. */
function ChiefThread({ asking }: { asking: boolean }) {
  const s = useRun((st) => st.s);
  const send = useRun((st) => st.send);
  const ava = s.agents[ORCHESTRATOR_ID];
  const list = s.messages.filter((m) => m.threadId === "orchestrator");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [list.length]);
  const thinking = ava && (ava.status === "working" || ava.status === "messaging");
  return (
    <aside style={{ borderLeft: "1px solid var(--line)", background: "var(--panel)", display: "flex", flexDirection: "column", height: "calc(100vh - 51px)", position: "sticky", top: 51 }} aria-label="Chief of Staff">
      <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)", display: "flex", gap: 10, alignItems: "center" }}>
        {ava && <Avatar seed={ava.id + ava.name} color={DEPARTMENTS.exec.color} size={34} headset />}
        <div>
          <div style={{ fontWeight: 700 }}>{ava?.name ?? "Chief of Staff"}</div>
          <div style={{ fontSize: 12.5, color: thinking ? "var(--live-ink)" : "var(--faint)" }}>{thinking ? ava?.activity || "Thinking…" : "Chief of Staff"}</div>
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        {list.map((m) => {
          const mine = m.from === "ceo";
          return (
            <div key={m.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "92%" }}>
              <div style={{ padding: "9px 12px", borderRadius: 12, fontSize: 14, lineHeight: 1.45, background: mine ? "var(--accent)" : "var(--bg-2)", color: mine ? "var(--accent-ink)" : "var(--text)" }}>
                {mine ? <span style={{ whiteSpace: "pre-wrap" }}>{m.text.length > 420 ? m.text.slice(0, 400) + "…" : m.text}</span> : <Markdown text={m.text} className="md-sm" />}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--faint)", marginTop: 2, textAlign: mine ? "right" : "left" }}>{clock(m.ts)}</div>
            </div>
          );
        })}
        {thinking && (
          <div style={{ alignSelf: "flex-start", padding: "9px 12px", borderRadius: 12, background: "var(--bg-2)", color: "var(--muted)" }}>
            <span className="typing"><span /><span /><span /></span>
          </div>
        )}
        <div ref={end} />
      </div>
      <div style={{ padding: 12, borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 8 }}>
        {asking && (
          <button className="btn btn-sm" onClick={() => void send({ type: "org.skip_questions" })} style={{ alignSelf: "flex-start" }}>
            Skip questions, use your judgment
          </button>
        )}
        <Composer placeholder={asking ? "Answer the question…" : `Message ${ava?.name ?? "your Chief of Staff"}…`} disabled={s.run?.provider === "replay"} disabledReason="This is a replay; it's read-only." onSend={(text) => send({ type: "chat.send", to: "orchestrator", text })} />
      </div>
    </aside>
  );
}
