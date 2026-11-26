import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowUpRight, Award, CheckCircle2, Download, ExternalLink, FileDown, Hourglass, Lock, MessageSquareText, PencilLine, Sparkles } from "lucide-react";
import { DEPARTMENTS, type Artifact, type RunState, type Ticket, type TicketStatus } from "@corp/shared";
import { useRun } from "../store/runStore";
import { Avatar } from "../ui/Avatar";
import { ArtifactContent, KIND_ICON, KIND_WORD } from "../ui/ArtifactContent";
import { ArtifactVisual } from "../ui/visuals/Visuals";
import { TICKET_STATUS } from "../ui/status";
import { fileUrl } from "../lib/api";
import { ago, clock } from "../lib/format";
import { Loading } from "./SessionLayout";
import { SendBar, SentMarks } from "../ui/Connectors";
import { PrintDoc, downloadFile, longDate, printAsPdf } from "../ui/PrintDoc";

/** Latest version of each file per ticket. */
function latest(s: RunState, ticketId: string): Artifact[] {
  const map = new Map<string, Artifact>();
  for (const id of s.artifactOrder) {
    const a = s.artifacts[id];
    if (a.ticketId !== ticketId) continue;
    const k = a.path;
    const prev = map.get(k);
    if (!prev || a.version >= prev.version) map.set(k, a);
  }
  return [...map.values()];
}

export function WorkPage() {
  const s = useRun((st) => st.s);
  const runId = useRun((st) => st.runId)!;
  const caughtUp = useRun((st) => st.caughtUp);
  if (!caughtUp && !s.run) return <Loading />;
  const tickets = s.ticketOrder.map((id) => s.tickets[id]).filter((t) => t.status !== "cancelled");
  const delivered = tickets.filter((t) => t.status === "done").length;
  const anyWork = tickets.some((t) => latest(s, t.id).length);
  let n = 0;
  return (
    <div className="page" style={{ maxWidth: 1320 }}>
      <h1 className="page-title">Deliverables</h1>
      <p className="page-sub">Everything the team has produced, drawn from the real files. Open one to read it in full, approve it, or send it back with notes.</p>
      {tickets.length === 0 ? (
        <Empty text="Deliverables appear here once the team is at work." />
      ) : (
        <>
          <Ribbon tickets={tickets} s={s} delivered={delivered} />
          {!anyWork && <Empty text="Nothing submitted yet. The first deliverables arrive a minute or two after work starts." />}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 330px), 1fr))", gap: 16, marginTop: 18 }}>
            {tickets.map((t) => {
              const arts = latest(s, t.id);
              if (!arts.length) return <GhostTile key={t.id} t={t} s={s} i={n++} />;
              return arts.map((a) => <Tile key={a.id} a={a} t={t} s={s} runId={runId} i={n++} />);
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** One chip per ticket: what's delivered, what's being made right now, what's still waiting. */
function Ribbon({ tickets, s, delivered }: { tickets: Ticket[]; s: RunState; delivered: number }) {
  return (
    <div style={{ marginTop: 20, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6, flex: "none" }}>
        <span className="num" style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1 }}>{delivered}</span>
        <span style={{ fontSize: 14, color: "var(--muted)" }}>of {tickets.length} delivered</span>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", flex: 1, minWidth: 260 }}>
        {tickets.map((t) => {
          const owner = s.agents[t.ownerId];
          const live = t.status === "in_progress";
          const done = t.status === "done";
          return (
            <a
              key={t.id}
              href={`#${t.id}`}
              className="pill"
              title={`${t.key} ${t.title} · ${owner?.name ?? ""} · ${TICKET_STATUS[t.status].word}`}
              style={{
                textDecoration: "none", gap: 6, height: 28, padding: "0 10px 0 8px",
                background: done ? "var(--done-soft)" : live ? "var(--live-soft)" : "transparent",
                color: done ? "var(--done-ink)" : live ? "var(--live-ink)" : "var(--faint)",
                boxShadow: done || live ? "none" : "inset 0 0 0 1px var(--line-2)",
              }}
            >
              {done ? <CheckCircle2 size={14} /> : live ? <span className="dot dot-live" /> : <span className="dot" style={{ background: owner ? `var(--dept-${owner.department})` : "var(--line-2)" }} />}
              <span style={{ maxWidth: 170, overflow: "hidden", textOverflow: "ellipsis" }}>{shortTitle(t.title)}</span>
            </a>
          );
        })}
      </div>
    </div>
  );
}

const shortTitle = (t: string) => t.split(/[:,(]/)[0].trim();

const enter = (i: number) => ({
  initial: { opacity: 0, y: 16, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  transition: { delay: Math.min(i, 10) * 0.05, duration: 0.55, ease: [0.16, 1, 0.3, 1] as const },
});

function Tile({ a, t, s, runId, i }: { a: Artifact; t: Ticket; s: RunState; runId: string; i: number }) {
  const owner = s.agents[t.ownerId];
  return (
    <motion.div {...enter(i)} id={t.id} style={{ scrollMarginTop: 80, display: "flex" }}>
      <Link to={a.id} className="card tile" style={{ flex: 1 }} aria-label={`${a.title}, ${KIND_WORD[a.kind].toLowerCase()} by ${owner?.name ?? "the team"}`}>
        <div className="tile-stage">
          <ArtifactVisual runId={runId} a={a} size="tile" />
          <span className="btn btn-sm tile-open" aria-hidden="true">Open <ArrowUpRight size={13} /></span>
        </div>
        <div style={{ padding: "12px 14px 14px", display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--faint)" }}>
            {owner && <Avatar seed={owner.id + owner.name} color={DEPARTMENTS[owner.department].color} size={20} />}
            <span>{owner?.name}</span>
            <span className="num">· {t.key}</span>
            <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6 }}><SentMarks runId={runId} artifactId={a.id} /><Verdict a={a} s={s} small /></span>
          </div>
          <div style={{ fontWeight: 700, fontSize: 16, letterSpacing: "-0.01em", marginTop: 2 }}>
            {a.title} <span className="num" style={{ color: "var(--faint)", fontWeight: 400, fontSize: 12 }}>v{a.version}</span>
          </div>
          <div style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.4 }}>{a.summary}</div>
        </div>
      </Link>
    </motion.div>
  );
}

function GhostTile({ t, s, i }: { t: Ticket; s: RunState; i: number }) {
  const owner = s.agents[t.ownerId];
  const live = t.status === "in_progress";
  const Icon = live ? Sparkles : Hourglass;
  return (
    <motion.div {...enter(i)} id={t.id} className="card ghost-tile" style={{ scrollMarginTop: 80, overflow: "hidden" }}>
      <div className={`ghost-stage${live ? " live" : ""}`}>
        <div style={{ textAlign: "center", color: live ? "var(--live-ink)" : "var(--faint)" }}>
          <Icon size={22} style={{ animation: live ? "spin 6s linear infinite" : undefined }} />
          <p style={{ fontSize: 13.5, marginTop: 6 }}>{live ? `${owner?.name ?? "The team"} is making this now` : t.status === "blocked" ? "Waiting on an earlier ticket" : "Up next"}</p>
        </div>
      </div>
      <div style={{ padding: "12px 14px 14px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--faint)" }}>
          {owner && <Avatar seed={owner.id + owner.name} color={DEPARTMENTS[owner.department].color} size={20} />}
          <span>{owner?.name}</span>
          <span className="num">· {t.key}</span>
          <span className={`pill ${TICKET_STATUS[t.status].pill}`} style={{ marginLeft: "auto", height: 22, fontSize: 12 }}>{TICKET_STATUS[t.status].word}</span>
        </div>
        <div style={{ fontWeight: 700, fontSize: 16, marginTop: 6, color: "var(--muted)" }}>{t.title}</div>
      </div>
    </motion.div>
  );
}

function Verdict({ a, s, small }: { a: Artifact; s: RunState; small?: boolean }) {
  const v = a.review.verdict;
  const by = a.review.by === "ceo" ? "you" : a.review.by === "auto" ? "quality check" : a.review.by ? s.agents[a.review.by]?.name ?? a.review.by : "";
  const size = small ? 12 : 15;
  if (v === "approved") return <span className="pill pill-done"><Award size={size} /> Approved{by && ` by ${by}`}</span>;
  if (v === "changes_requested") return <span className="pill pill-warn"><PencilLine size={size} /> Changes requested{by && ` by ${by}`}</span>;
  return <span className="pill pill-accent"><Hourglass size={size} /> In review</span>;
}

export function DeliverablePage() {
  const { artifactId } = useParams();
  const s = useRun((st) => st.s);
  const runId = useRun((st) => st.runId)!;
  const caughtUp = useRun((st) => st.caughtUp);
  const send = useRun((st) => st.send);
  const toast = useRun((st) => st.toast);
  const nav = useNavigate();
  const [notes, setNotes] = useState("");
  const [asking, setAsking] = useState(false);
  const a = artifactId ? s.artifacts[artifactId] : undefined;
  if (!caughtUp && !a) return <Loading />;
  if (!a) return <div className="page"><p>That deliverable isn't in this session.</p><Link to="../work">All deliverables</Link></div>;
  const t = s.tickets[a.ticketId];
  const author = s.agents[a.authorId];
  const versions = s.artifactOrder.map((x) => s.artifacts[x]).filter((x) => x.ticketId === a.ticketId && x.path === a.path);
  const isCurrent = t ? a.version === t.revision + 1 : true;
  const canReview = !!t && isCurrent && (t.status === "in_review" || t.status === "done") && s.run?.provider !== "replay" && t.kind !== "report";
  const Icon = KIND_ICON[a.kind];
  const printable = a.kind === "markdown" || a.kind === "csv" || a.kind === "json";
  const company = s.run?.companyName ?? "Corp City";
  const fileName = a.path.split("/").pop() || a.title;
  // A website is a folder: offer its index.html under a readable name.
  const saveAs = a.kind === "site" ? `${company} website.html` : versions.length > 1 ? fileName.replace(/(\.[^.]+)?$/, `-v${a.version}$1`) : fileName;
  const download = () => downloadFile(fileUrl(runId, a.path), saveAs).catch(() => toast("Couldn't download that file. Try Open file instead.", "error"));

  const review = async (verdict: "approved" | "changes_requested") => {
    const ok = await send({ type: "artifact.review", artifactId: a.id, verdict, notes: notes.trim() || undefined });
    if (!ok) return;
    toast(verdict === "approved" ? `Approved “${a.title}”.` : `Sent back to ${author?.name ?? "the author"} with your notes.`, "ok");
    setAsking(false);
    setNotes("");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <header style={{ padding: "18px 32px 14px", display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", borderBottom: "1px solid var(--line)", background: "var(--panel)" }}>
        <button className="btn btn-ghost btn-sm" onClick={() => (history.length > 1 ? nav(-1) : nav("../work"))} aria-label="Back">
          <ArrowLeft size={15} />
        </button>
        <span style={{ width: 38, height: 38, borderRadius: 10, display: "grid", placeItems: "center", background: "var(--accent-soft)", color: "var(--accent)" }}>
          <Icon size={18} />
        </span>
        <div style={{ flex: 1, minWidth: 240 }}>
          <h1 style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.01em" }}>{a.title}</h1>
          <p style={{ fontSize: 13.5, color: "var(--muted)", display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            {KIND_WORD[a.kind]} ·
            {author && (
              <Link to={`../agents/${author.id}`} style={{ display: "inline-flex", gap: 5, alignItems: "center", color: "inherit" }}>
                <Avatar seed={author.id + author.name} color={DEPARTMENTS[author.department].color} size={18} /> {author.name}
              </Link>
            )}
            {t && <span className="num">· {t.key}</span>}
            <span>· {ago(a.createdAt)}</span>
          </p>
        </div>
        {versions.length > 1 && (
          <div role="tablist" aria-label="Versions" style={{ display: "flex", gap: 3, padding: 3, borderRadius: 10, background: "var(--bg-2)" }}>
            {versions.map((x) => (
              <Link key={x.id} role="tab" aria-selected={x.id === a.id} to={`../work/${x.id}`} replace className="num" style={{ borderRadius: 7, padding: "4px 10px", fontSize: 12.5, textDecoration: "none", background: x.id === a.id ? "var(--panel)" : "transparent", color: x.id === a.id ? "var(--text)" : "var(--faint)", boxShadow: x.id === a.id ? "var(--shadow-1)" : undefined }}>
                v{x.version}
              </Link>
            ))}
          </div>
        )}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button className="btn btn-sm" onClick={() => void download()} title={`Save ${saveAs}`}>
            <Download size={14} /> Download
          </button>
          {printable && (
            <button className="btn btn-sm" onClick={() => printAsPdf(`${company} - ${a.title}${versions.length > 1 ? ` v${a.version}` : ""}`)} title="Opens the print dialog: choose “Save as PDF”">
              <FileDown size={14} /> PDF
            </button>
          )}
          <a className="btn btn-sm btn-ghost" href={fileUrl(runId, a.path)} target="_blank" rel="noreferrer">
            <ExternalLink size={14} /> Open file
          </a>
        </div>
      </header>
      {printable && (
        <PrintDoc
          kicker={`${company} · ${KIND_WORD[a.kind]}${versions.length > 1 ? ` · v${a.version}` : ""}`}
          title={a.title}
          meta={`By ${author ? `${author.name}, ${author.title}` : "the team"} · ${longDate(a.createdAt)}${a.review.verdict === "approved" ? " · Approved" : ""}`}
        >
          <ArtifactContent runId={runId} a={a} bare />
        </PrintDoc>
      )}
      {s.run?.provider !== "replay" && <SendBar runId={runId} artifactId={a.id} roleId={author?.roleId} />}

      <div style={{ flex: 1, minHeight: 0, overflow: "auto", background: a.kind === "site" ? "#fff" : "var(--panel)", display: "flex", flexDirection: "column" }}>
        <div style={{ flex: 1, minHeight: a.kind === "site" ? 560 : undefined, display: "flex", flexDirection: "column" }}>
          {(a.kind === "markdown" || a.kind === "csv" || a.kind === "json") && <Glance runId={runId} a={a} />}
          <ArtifactContent runId={runId} a={a} />
        </div>
      </div>

      <footer style={{ borderTop: "1px solid var(--line)", padding: "12px 32px", background: "var(--panel)", display: "flex", flexDirection: "column", gap: 10, position: "sticky", bottom: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <Verdict a={a} s={s} />
          {a.review.notes && <span style={{ color: "var(--muted)", fontSize: 13.5, flex: 1, minWidth: 200 }}>“{a.review.notes}”</span>}
          <span style={{ flex: 1 }} />
          {author && (
            <Link className="btn btn-ghost" to={`../agents/${author.id}`}>
              <MessageSquareText size={15} /> Talk to {author.name}
            </Link>
          )}
          {canReview && !asking && (
            <>
              <button className="btn" onClick={() => setAsking(true)}>
                <PencilLine size={15} /> Request changes
              </button>
              {a.review.verdict === "pending" && (
                <button className="btn btn-primary" onClick={() => void review("approved")}>
                  <Award size={15} /> Approve
                </button>
              )}
            </>
          )}
          {!isCurrent && <span style={{ fontSize: 13, color: "var(--faint)" }}>Older version, kept for comparison.</span>}
        </div>
        {asking && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (notes.trim()) void review("changes_requested");
            }}
            style={{ display: "flex", gap: 10, alignItems: "flex-end" }}
          >
            <textarea
              autoFocus
              className="field"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={`What should ${author?.name ?? "they"} change? e.g. “Make the tagline warmer and mention gifting.”`}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && notes.trim()) void review("changes_requested");
              }}
            />
            <button type="button" className="btn btn-ghost" onClick={() => setAsking(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={!notes.trim()}>Send back</button>
          </form>
        )}
      </footer>
    </div>
  );
}

/** The drawn version of the file, above the full text. Hidden when there's nothing to draw. */
function Glance({ runId, a }: { runId: string; a: Artifact }) {
  return (
    <section className="glance" aria-label="At a glance" style={{ padding: "26px 36px 6px", maxWidth: 980 }}>
      <ArtifactVisual runId={runId} a={a} size="full" />
    </section>
  );
}

const COLUMNS: { label: string; statuses: TicketStatus[]; tone: string }[] = [
  { label: "Up next", statuses: ["todo"], tone: "var(--faint)" },
  { label: "Waiting on others", statuses: ["blocked"], tone: "var(--faint)" },
  { label: "In progress", statuses: ["in_progress"], tone: "var(--live)" },
  { label: "In review", statuses: ["in_review", "changes_requested"], tone: "var(--accent)" },
  { label: "Done", statuses: ["done"], tone: "var(--done)" },
];

export function BoardPage() {
  const s = useRun((st) => st.s);
  const caughtUp = useRun((st) => st.caughtUp);
  if (!caughtUp && !s.run) return <Loading />;
  const tickets = s.ticketOrder.map((id) => s.tickets[id]).filter((t) => t.status !== "cancelled");
  const done = tickets.filter((t) => t.status === "done").length;
  return (
    <div className="page" style={{ maxWidth: "none" }}>
      <h1 className="page-title">Board</h1>
      <p className="page-sub">How your Chief of Staff split the launch into tickets, and who is waiting on whom.</p>
      {tickets.length === 0 ? (
        <Empty text="Tickets appear once the Chief of Staff plans the work, right after you approve the team." />
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "18px 0", maxWidth: 520 }}>
            <div style={{ flex: 1, height: 6, borderRadius: 9, background: "var(--line)", overflow: "hidden" }}>
              <div style={{ width: `${(done / tickets.length) * 100}%`, height: "100%", background: "var(--done)", transition: "width 600ms var(--ease-out)" }} />
            </div>
            <span className="num" style={{ fontSize: 12.5, color: "var(--muted)" }}>{done}/{tickets.length} done</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(200px, 1fr))", gap: 12, overflowX: "auto", paddingBottom: 8 }}>
            {COLUMNS.map((c) => {
              const list = tickets.filter((t) => c.statuses.includes(t.status));
              return (
                <section key={c.label} style={{ background: "var(--bg-2)", borderRadius: 14, padding: 10, minHeight: 200 }} aria-label={c.label}>
                  <h2 style={{ fontSize: 13.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 7, margin: "2px 4px 10px" }}>
                    <span style={{ width: 8, height: 8, borderRadius: 9, background: c.tone }} /> {c.label}
                    <span className="num" style={{ color: "var(--faint)", fontWeight: 400, marginLeft: "auto" }}>{list.length}</span>
                  </h2>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {list.map((t) => (
                      <TicketCard key={t.id} t={t} s={s} />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function TicketCard({ t, s }: { t: Ticket; s: RunState }) {
  const owner = s.agents[t.ownerId];
  const deps = t.dependsOn.map((d) => s.tickets[d]).filter(Boolean);
  return (
    <Link to={owner ? `../agents/${owner.id}` : "#"} className="card" style={{ display: "block", padding: "10px 11px", textDecoration: "none", color: "inherit" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <span className="num" style={{ fontSize: 12, color: "var(--faint)" }}>{t.key}</span>
        {t.revision > 0 && <span className="pill pill-warn" style={{ height: 20, fontSize: 11.5 }}>Revision {t.revision}</span>}
        {t.status === "changes_requested" && <span className="pill pill-warn" style={{ height: 20, fontSize: 11.5 }}>Changes requested</span>}
      </div>
      <div style={{ fontWeight: 650, fontSize: 14, marginTop: 3 }}>{t.title}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
        {owner && <Avatar seed={owner.id + owner.name} color={DEPARTMENTS[owner.department].color} size={20} />}
        <span style={{ fontSize: 12.5, color: "var(--muted)" }}>{owner?.name}</span>
      </div>
      {deps.length > 0 && (
        <div style={{ fontSize: 12, color: "var(--faint)", marginTop: 6, display: "flex", gap: 4, alignItems: "center" }}>
          <Lock size={11} /> after {deps.map((d) => d.key).join(", ")}
        </div>
      )}
    </Link>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <div style={{ border: "1px dashed var(--line-2)", borderRadius: 14, padding: "28px 20px", textAlign: "center", color: "var(--muted)", marginTop: 20, fontSize: 14.5 }}>
      {text}
    </div>
  );
}

export { clock };
