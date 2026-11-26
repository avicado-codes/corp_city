import { memo } from "react";
import { Link } from "react-router-dom";
import { CornerDownRight, RotateCcw, ThumbsUp } from "lucide-react";
import { DEPARTMENTS, ORCHESTRATOR_ID, type AgentUpdate, type RunState } from "@corp/shared";
import { Avatar } from "../ui/Avatar";
import { KIND_ICON } from "../ui/ArtifactContent";
import { ago, clock } from "../lib/format";

interface Props {
  u: AgentUpdate;
  s: RunState;
  runId: string;
  /** Card links to the agent page focused on this update. */
  linkToAgent?: boolean;
  highlighted?: boolean;
  compact?: boolean;
  onLike?: () => void;
  onRedo?: () => void;
}

export const UpdateCard = memo(function UpdateCard({ u, s, runId, linkToAgent, highlighted, compact, onLike, onRedo }: Props) {
  const a = s.agents[u.agentId];
  const t = u.ticketId ? s.tickets[u.ticketId] : undefined;
  const isChief = u.agentId === ORCHESTRATOR_ID;
  const responded = u.response;
  const body = (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
        {a && <Avatar seed={a.id + a.name} color={DEPARTMENTS[a.department].color} size={compact ? 26 : 30} headset={isChief} label={a.name} />}
        <div style={{ minWidth: 0, flex: 1, lineHeight: 1.25 }}>
          <div style={{ fontSize: 13.5, fontWeight: 650, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {a?.name ?? "Agent"} <span style={{ fontWeight: 500, color: "var(--muted)" }}>· {a?.title}</span>
          </div>
          <div style={{ fontSize: 12, color: "var(--faint)" }}>
            <time dateTime={u.ts} title={clock(u.ts)}>{ago(u.ts)}</time>
            {t && <span className="num"> · {t.key}</span>}
            {!u.final && <span> · in progress</span>}
          </div>
        </div>
      </div>
      <p style={{ fontSize: 14.5, lineHeight: 1.45, marginTop: 8 }}>{u.summary}</p>
      {!compact && u.steps.length > 1 && (
        <ul style={{ listStyle: "none", margin: "7px 0 0", padding: 0, display: "grid", gap: 2 }}>
          {u.steps.slice(-4).map((st, i) => (
            <li key={i} style={{ fontSize: 12.5, color: "var(--muted)", display: "flex", gap: 6, alignItems: "baseline" }}>
              <CornerDownRight size={11} style={{ flex: "none", color: "var(--faint)" }} /> {st}
            </li>
          ))}
        </ul>
      )}
    </>
  );
  return (
    <article
      id={`upd-${u.id}`}
      className="card"
      style={{
        padding: compact ? "10px 12px" : "12px 14px",
        boxShadow: highlighted ? "0 0 0 2px var(--accent), var(--shadow-2)" : "var(--shadow-1)",
        transition: "box-shadow 200ms",
      }}
    >
      {linkToAgent && a ? (
        <Link to={`/s/${runId}/agents/${a.id}?update=${u.id}`} style={{ color: "inherit", textDecoration: "none", display: "block" }} aria-label={`Open ${a.name}'s update`}>
          {body}
        </Link>
      ) : (
        body
      )}
      {u.artifactIds.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 9 }}>
          {u.artifactIds.map((id) => {
            const art = s.artifacts[id];
            if (!art) return null;
            const Icon = KIND_ICON[art.kind];
            return (
              <Link key={id} to={`/s/${runId}/work/${id}`} className="pill pill-accent" style={{ textDecoration: "none" }}>
                <Icon size={13} /> {art.title}
              </Link>
            );
          })}
        </div>
      )}
      {(onLike || onRedo || responded) && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10 }}>
          {responded ? (
            <span className={`pill ${responded.verdict === "liked" ? "pill-done" : "pill-warn"}`}>
              {responded.verdict === "liked" ? <ThumbsUp size={12} /> : <RotateCcw size={12} />}
              {responded.verdict === "liked" ? "You liked this" : `You asked for a redo${responded.text ? `: “${responded.text.length > 60 ? responded.text.slice(0, 58) + "…" : responded.text}”` : ""}`}
            </span>
          ) : (
            <>
              {onLike && (
                <button className="btn btn-sm btn-ghost" onClick={onLike} style={{ paddingLeft: 8 }}>
                  <ThumbsUp size={14} /> Looks good
                </button>
              )}
              {onRedo && (
                <button className="btn btn-sm" onClick={onRedo}>
                  <RotateCcw size={14} /> Ask for changes
                </button>
              )}
            </>
          )}
        </div>
      )}
    </article>
  );
});
