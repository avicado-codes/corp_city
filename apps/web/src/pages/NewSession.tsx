import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, Check, CircleAlert, FileText, Image as ImageIcon, KeyRound, Paperclip, Sparkles, X } from "lucide-react";
import { DELIVERABLES, LOCAL_CLAUDE, ROLES_BY_ID, VENDOR_LABEL, detectKey, hintedDeliverables } from "@corp/shared";
import { EXAMPLES, ExampleGallery, TeamPreview } from "./newSessionParts";
import { DELIVERABLE_ICON } from "../ui/visuals/meta";
import { api, ApiError, type Health, type KeyCheck } from "../lib/api";
import { saveKey, savedKey, useUser } from "../lib/user";
import { Brand } from "../ui/Brand";
import { ThemeToggle } from "../ui/ThemeToggle";
import { ConnectorPicker } from "../ui/Connectors";


const IMG = /\.(jpe?g|png|webp)$/i;
const DOC = /\.(pdf|txt|md|csv|json)$/i;
const MAX_FILES = 8;
const MAX_MB = 10;

type Mode = "key" | "demo";

export function NewSession() {
  const user = useUser();
  const nav = useNavigate();
  const [mode, setMode] = useState<Mode>(savedKey() ? "key" : "key");
  const [key, setKey] = useState(savedKey());
  const [remember, setRemember] = useState(!!savedKey());
  const [keyState, setKeyState] = useState<"idle" | "checking" | "ok" | "bad">("idle");
  const [keyErr, setKeyErr] = useState<string | null>(null);
  const [pitch, setPitch] = useState("");
  const [title, setTitle] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [picks, setPicks] = useState<string[]>([]);
  const [stage, setStage] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [limits, setLimits] = useState<NonNullable<Health["session"]>>({ demoMaxHires: 8, liveMaxHires: 6, localMaxHires: 4, budgetUsd: 4, localClaude: false });
  const [checked, setChecked] = useState<KeyCheck | null>(null);
  const kind = detectKey(key);
  const local = mode === "key" && kind?.engine === "local";
  useEffect(() => {
    setKeyState("idle");
    setChecked(null);
  }, [key]);
  useEffect(() => {
    api.health().then((h) => h.session && setLimits(h.session)).catch(() => {});
  }, []);
  const hinted = useMemo(() => hintedDeliverables(pitch), [pitch]);
  // The example currently applied. Clicking it again takes back exactly what it filled in: its text
  // (unless you've since rewritten it) and its ticks (your own extra ticks stay).
  const [applied, setApplied] = useState<string | null>(null);
  const activeExample = applied;
  const toggleExample = (e: (typeof EXAMPLES)[number]) => {
    const prev = EXAMPLES.find((x) => x.id === applied);
    const withoutPrev = (cur: string[]) => (prev ? cur.filter((id) => !prev.picks.includes(id)) : cur);
    if (prev?.id === e.id) {
      setPicks(withoutPrev);
      if (pitch === e.pitch) setPitch("");
      if (title === e.title) setTitle("");
      setApplied(null);
      return;
    }
    setPicks((cur) => [...new Set([...withoutPrev(cur), ...e.picks])]);
    setPitch(e.pitch);
    setTitle(e.title);
    setApplied(e.id);
  };
  const togglePick = (id: string) => setPicks((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  if (!user) return <Navigate to="/login" replace />;

  const addFiles = (list: FileList | File[]) => {
    const incoming = [...list];
    const bad = incoming.filter((f) => !IMG.test(f.name) && !DOC.test(f.name));
    const big = incoming.filter((f) => f.size > MAX_MB * 1024 * 1024);
    const ok = incoming.filter((f) => !bad.includes(f) && !big.includes(f));
    const next = [...files, ...ok].slice(0, MAX_FILES);
    setFiles(next);
    setFileErr(
      bad.length ? `Skipped ${bad.map((f) => f.name).join(", ")}: use JPG, PNG, WebP, PDF, TXT, MD, CSV or JSON.`
      : big.length ? `Skipped ${big.map((f) => f.name).join(", ")}: files must be under ${MAX_MB} MB.`
      : files.length + ok.length > MAX_FILES ? `Up to ${MAX_FILES} files per session.` : null,
    );
  };

  const check = async () => {
    setKeyState("checking");
    setKeyErr(null);
    try {
      setChecked(await api.checkKey(key.trim()));
      setKeyState("ok");
      return true;
    } catch (x) {
      setKeyState("bad");
      setKeyErr(x instanceof ApiError ? x.message : "Couldn't check the key.");
      return false;
    }
  };

  const valid = pitch.trim().length >= 20 && (mode === "demo" || key.trim().length > 0);

  const submit = async () => {
    setErr(null);
    if (mode === "key" && keyState !== "ok" && !(await check())) return;
    saveKey(mode === "key" && remember ? key.trim() : null);
    try {
      setStage("Creating your session…");
      const { runId } = await api.createSession({ pitch: pitch.trim(), title: title.trim() || undefined, deliverables: picks, apiKey: mode === "key" ? key.trim() : undefined });
      if (files.length) {
        setStage(`Uploading ${files.length} file${files.length > 1 ? "s" : ""}…`);
        await api.upload(runId, files);
      }
      setStage("Briefing your Chief of Staff…");
      await api.start(runId);
      nav(`/s/${runId}/team`);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "Something went wrong. Try again.");
      setStage(null);
    }
  };

  return (
    <div style={{ minHeight: "100vh" }}>
      <header style={{ borderBottom: "1px solid var(--line)", background: "var(--panel)" }}>
        <div style={{ maxWidth: 1180, margin: "0 auto", padding: "14px 28px", display: "flex", alignItems: "center", gap: 14 }}>
          <Brand to="/sessions" />
          <span style={{ flex: 1 }} />
          <ThemeToggle />
          <Link to="/sessions" className="btn btn-ghost btn-sm"><ArrowLeft size={14} /> Your sessions</Link>
        </div>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !stage) void submit();
        }}
        style={{ maxWidth: 1180, margin: "0 auto", padding: "34px 28px 120px" }}
        className="new-grid"
      >
        <div style={{ minWidth: 0 }}>
        <h1 className="page-title">New session</h1>
        <p className="page-sub">Tell your Chief of Staff about the business. They'll propose a team for you to approve.</p>

        {/* 1. Key */}
        <Section title="Model API key" hint="Paste a key from Anthropic, Google Gemini, OpenAI, OpenRouter or Groq. Your agents call that provider directly, billed to the key.">
          {mode === "key" ? (
            <>
              <div style={{ display: "flex", gap: 8 }}>
                <div style={{ position: "relative", flex: 1 }}>
                  <KeyRound size={16} style={{ position: "absolute", left: 12, top: 13, color: "var(--faint)" }} />
                  <input
                    className="field"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="sk-ant-…, AIza… / AQ.…, sk-…, gsk_…"
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                    aria-invalid={keyState === "bad"}
                    aria-describedby="key-help"
                    aria-label="Model API key"
                    style={{ paddingLeft: 36, fontFamily: key ? "var(--font-mono)" : undefined }}
                  />
                </div>
                <button type="button" className="btn" onClick={() => void check()} disabled={!key.trim() || keyState === "checking"} style={{ height: 44 }}>
                  {keyState === "checking" ? "Checking…" : keyState === "ok" ? <><Check size={15} color="var(--done)" /> Works</> : "Check key"}
                </button>
              </div>
              <div id="key-help" style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 8, flexWrap: "wrap" }}>
                {keyErr ? (
                  <span style={{ color: "var(--err)", fontSize: 13.5, display: "inline-flex", gap: 6, alignItems: "center" }}><CircleAlert size={14} /> {keyErr}</span>
                ) : key.trim() ? (
                  <KeyBadge kind={kind} checked={checked} />
                ) : (
                  <span style={{ fontSize: 13, color: "var(--faint)" }}>Kept in server memory only, never written to the session files.</span>
                )}
                <label style={{ fontSize: 13.5, display: "inline-flex", gap: 7, alignItems: "center", cursor: "pointer", marginLeft: "auto" }}>
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} style={{ accentColor: "var(--accent)" }} /> Remember on this device
                </label>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 10, marginLeft: -10 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("demo")}>
                  No key? Use the free demo agents instead
                </button>
                {limits.localClaude && !local && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setKey(LOCAL_CLAUDE)} title="Runs headless Claude Code on the machine this server runs on, using its own Claude login">
                    Use this computer's Claude (<span className="num">claude -p</span>)
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="card" style={{ padding: "12px 14px", display: "flex", gap: 12, alignItems: "flex-start", background: "var(--sunk)", boxShadow: "none" }}>
              <Sparkles size={18} color="var(--accent)" style={{ flex: "none", marginTop: 2 }} />
              <div style={{ flex: 1 }}>
                <p style={{ fontWeight: 650 }}>Free demo agents</p>
                <p style={{ fontSize: 14, color: "var(--muted)", marginTop: 2 }}>Scripted agents run the same workflow (team, tickets, updates, redo) at no cost. Their work is canned, so it won't reflect your brief closely.</p>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setMode("key")}>Use a key</button>
            </div>
          )}
        </Section>

        {/* 2. Context */}
        <Section
          title="Your business"
          hint="What you sell, who buys it, and what you want this launch to achieve. Plain words are fine."
        >
          <ExampleGallery
            active={activeExample}
            demo={mode === "demo"}
            onPick={toggleExample}
          />
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Short name for this session (optional), e.g. Handmade candle shop" aria-label="Session name" maxLength={80} />
          <textarea
            className="field"
            rows={6}
            value={pitch}
            onChange={(e) => setPitch(e.target.value)}
            placeholder="e.g. I bake sourdough at home and want to sell to local cafés. I need a price list and a simple website…"
            aria-label="Describe the business"
            style={{ marginTop: 8, lineHeight: 1.55 }}
            maxLength={6000}
          />
          <div style={{ fontSize: 12.5, color: pitch.trim().length && pitch.trim().length < 20 ? "var(--warn)" : "var(--faint)", marginTop: 4, textAlign: "right" }} className="num">
            {pitch.trim().length && pitch.trim().length < 20 ? "A little more detail, please · " : ""}
            {pitch.length}/6000
          </div>
        </Section>

        {/* 3. Files */}
        <Section title="Files" hint="Product photos go on the website. Documents (a price list, notes, a plan) give the team context.">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => input.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
            style={{
              border: `1.5px dashed ${drag ? "var(--accent)" : "var(--line-2)"}`, borderRadius: 14, padding: "22px 18px", textAlign: "center", cursor: "pointer",
              background: drag ? "var(--accent-soft)" : "var(--panel)", transition: "background 160ms, border-color 160ms",
            }}
          >
            <Paperclip size={20} color="var(--accent)" />
            <p style={{ fontWeight: 600, marginTop: 6 }}>Drop files here, or click to choose</p>
            <p style={{ fontSize: 13, color: "var(--faint)", marginTop: 2 }}>Photos: JPG, PNG, WebP · Documents: PDF, TXT, MD, CSV, JSON · up to {MAX_FILES} files, {MAX_MB} MB each</p>
            <input ref={input} type="file" multiple hidden accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.md,.csv,.json" onChange={(e) => e.target.files && addFiles(e.target.files)} />
          </div>
          {fileErr && <p style={{ color: "var(--warn)", fontSize: 13.5, marginTop: 8 }}>{fileErr}</p>}
          {files.length > 0 && (
            <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 8 }}>
              {files.map((f, i) => (
                <FileChip key={f.name + i} f={f} onRemove={() => setFiles(files.filter((_, j) => j !== i))} />
              ))}
            </ul>
          )}
        </Section>

        {/* 4. Deliverables */}
        <Section title="What do you need delivered?" hint="Your Chief of Staff hires an owner for each one you tick. Leave them all unticked to let them decide from your brief.">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 8 }} role="group" aria-label="Deliverables">
            {DELIVERABLES.map((d) => {
              const on = picks.includes(d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => togglePick(d.id)}
                  style={{
                    all: "unset", boxSizing: "border-box", cursor: "pointer", padding: "11px 12px", borderRadius: 12, display: "flex", gap: 11, alignItems: "flex-start",
                    background: on ? "var(--accent-soft)" : "var(--panel)",
                    boxShadow: on ? "inset 0 0 0 1.5px var(--accent)" : "inset 0 0 0 1px var(--line-2)",
                    transition: "background 140ms, box-shadow 140ms",
                  }}
                >
                  <DeliverableGlyph id={d.id} dept={ROLES_BY_ID[d.roles[0]]?.department ?? "exec"} on={on} />
                  <span style={{ flex: 1 }}>
                    <span style={{ display: "block", fontWeight: 650, fontSize: 14.5 }}>{d.label}</span>
                    <span style={{ display: "block", fontSize: 13, color: "var(--muted)", marginTop: 1 }}>{d.description}</span>
                    {!on && hinted.includes(d.id) && <span className="in-brief">In your brief</span>}
                  </span>
                  <span className={`tick${on ? " on" : ""}`} aria-hidden="true">
                    <Check size={12} strokeWidth={3.2} />
                  </span>
                </button>
              );
            })}
          </div>
        </Section>

        {/* 5. Connectors */}
        <Section title="Connectors" hint="Send finished deliverables straight to the tools you use. The ones that fit what you ticked come first. Demo: connecting and sending are simulated.">
          <ConnectorPicker picks={picks} />
        </Section>

        </div>

        <TeamPreview
          picks={picks}
          hinted={hinted}
          cap={mode === "demo" ? limits.demoMaxHires : local ? limits.localMaxHires : limits.liveMaxHires}
          demo={mode === "demo"}
          local={local}
          budgetUsd={limits.budgetUsd}
          onPick={togglePick}
        />

        <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: "color-mix(in oklab, var(--bg) 90%, var(--panel))", borderTop: "1px solid var(--line)", zIndex: 10 }}>
          <div style={{ maxWidth: 1180, margin: "0 auto", padding: "14px 28px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <p style={{ flex: 1, fontSize: 13.5, color: err ? "var(--err)" : "var(--muted)", minWidth: 220 }}>
              {err ??
                stage ??
                (mode === "demo"
                  ? "Free demo agents. Nothing is billed."
                  : local
                    ? "Headless Claude runs on this computer, on its own Claude login."
                    : `Agents run on your ${kind?.engine === "api" ? VENDOR_LABEL[kind.vendor] : "API"} key, capped at $${limits.budgetUsd} for the session.`)}
            </p>
            <button className="btn btn-primary btn-lg" disabled={!valid || !!stage}>
              {stage ? "Working…" : "Create session"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function DeliverableGlyph({ id, dept, on }: { id: string; dept: string; on: boolean }) {
  const Icon = DELIVERABLE_ICON[id] ?? Sparkles;
  return (
    <span
      className="glyph"
      style={{
        width: 34, height: 34, borderRadius: 10, flex: "none", display: "grid", placeItems: "center",
        color: `var(--dept-${dept})`,
        background: `color-mix(in oklab, var(--dept-${dept}) ${on ? 22 : 12}%, var(--panel))`,
        transform: on ? "rotate(-6deg) scale(1.06)" : "none",
        transition: "transform 320ms var(--ease-out), background 200ms",
      }}
    >
      <Icon size={17} strokeWidth={2.1} />
    </span>
  );
}

function Section({ title, hint, aside, children }: { title: string; hint: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section style={{ marginTop: 30 }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10, marginBottom: 10 }}>
        <div style={{ flex: 1 }}>
          <h2 style={{ fontSize: 17, fontWeight: 700 }}>{title}</h2>
          <p style={{ fontSize: 14, color: "var(--muted)", marginTop: 2 }}>{hint}</p>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function FileChip({ f, onRemove }: { f: File; onRemove: () => void }) {
  const isImg = IMG.test(f.name);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!isImg) return;
    const u = URL.createObjectURL(f);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [f, isImg]);
  return (
    <li className="card" style={{ display: "flex", alignItems: "center", gap: 10, padding: 8, boxShadow: "none" }}>
      {url ? (
        <img src={url} alt="" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 8, flex: "none" }} />
      ) : (
        <span style={{ width: 40, height: 40, borderRadius: 8, background: "var(--bg-2)", display: "grid", placeItems: "center", color: "var(--muted)", flex: "none" }}>
          {isImg ? <ImageIcon size={17} /> : <FileText size={17} />}
        </span>
      )}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</div>
        <div style={{ fontSize: 12, color: "var(--faint)" }}>{isImg ? "Photo" : "Document"} · {(f.size / 1024).toFixed(0)} KB</div>
      </div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onRemove} aria-label={`Remove ${f.name}`} style={{ width: 28, padding: 0 }}>
        <X size={14} />
      </button>
    </li>
  );
}

/** What the pasted key will run on, as you type; after a check, which models it gets. */
function KeyBadge({ kind, checked }: { kind: ReturnType<typeof detectKey>; checked: KeyCheck | null }) {
  const tone = kind ? "var(--muted)" : "var(--warn)";
  const text = !kind
    ? "Not a key I recognise yet: Anthropic (sk-ant-), Gemini (AIza or AQ.), OpenAI (sk-), OpenRouter (sk-or-) or Groq (gsk_)."
    : kind.engine === "local"
      ? "Headless Claude on this computer (its own Claude login)."
      : checked?.engine === "api" && checked.models
        ? `${VENDOR_LABEL[kind.vendor]} · ${checked.models.fast}${checked.models.strong !== checked.models.fast ? ` (${checked.models.strong} for planning and the website)` : ""}`
        : `${VENDOR_LABEL[kind.vendor]} key`;
  return <span style={{ fontSize: 13, color: tone }}>{text}</span>;
}
