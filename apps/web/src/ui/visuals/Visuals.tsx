// Deliverables, drawn. Each artifact gets a picture of what's actually in it: research becomes a
// price chart, a palette becomes paint chips, a checklist ticks itself off. Every number and word
// shown here is parsed from the real file; nothing is decorative filler.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Clapperboard, Images, Layers, MessageCircleQuestion, Play, Sparkle, Tag } from "lucide-react";
import type { Artifact, ArtifactData } from "@corp/shared";
import { fileUrl } from "../../lib/api";
import { Avatar } from "../Avatar";
import {
  breakEven,
  checklist,
  copyBits,
  economics,
  fonts,
  keyNumbers,
  marginPct,
  outline,
  priceRange,
  sections,
  svgBlock,
  swatches,
  tableBars,
  type Bar,
  type Econ,
  type Section,
  type Swatch,
} from "./parse";

export type VizSize = "tile" | "full";

// ───────────────────────────── loading

const cache = new Map<string, Promise<string>>();
function loadText(url: string) {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

export function useArtifactText(runId: string, a: Artifact) {
  const url = fileUrl(runId, a.path);
  const key = `${url}?v=${a.id}`;
  const textual = a.kind === "markdown" || a.kind === "csv" || a.kind === "json";
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!textual) return;
    let alive = true;
    setText(null);
    setFailed(false);
    loadText(key)
      .then((t) => alive && setText(t))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [key, textual]);
  return { text, failed, url };
}

// ───────────────────────────── chooser

const base = (p: string) => p.split("/").pop()!.toLowerCase();

/** Picks the drawing that fits this artifact's content. Returns null for the viewer when the
 *  content view already is the picture (site, video, image). */
export function ArtifactVisual({ runId, a, size }: { runId: string; a: Artifact; size: VizSize }) {
  const { text, failed, url } = useArtifactText(runId, a);
  if (a.kind === "site") return size === "tile" ? <SiteThumb url={url} title={a.title} /> : null;
  if (a.kind === "video") return size === "tile" ? <VideoThumb url={url} /> : null;
  if (a.kind === "image") return size === "tile" ? <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : null;
  // Structured data from the agent: draw it straight away, no parsing (and no waiting for the file).
  if (a.data) {
    const drawn = fromData(a.data, size, text ? svgBlock(text) : null);
    if (drawn) return drawn;
  }
  if (failed) return size === "tile" ? <Quiet>Preview unavailable</Quiet> : null;
  if (text === null) return size === "tile" ? <StageSkeleton /> : null;
  return pick(a, text, size);
}

function fromData(d: ArtifactData, size: VizSize, svg: string | null): ReactNode {
  switch (d.type) {
    case "price_bars":
      return <Bars bars={d.items} range={d.range ?? null} size={size} color="var(--dept-research)" valueWord="price" />;
    case "cost_bars":
      return <Bars bars={d.items} range={null} size={size} color="var(--dept-ops)" valueWord="cost per order" />;
    case "economics":
      return <Economics rows={d.items.map((x) => ({ ...x, margin: x.price > 0 ? Math.round((1 - x.cost / x.price) * 100) : 0 }))} size={size} />;
    case "palette":
      return <Brand swatches={d.colors.map((c) => ({ ...c, hex: c.hex.toUpperCase() }))} fonts={d.fonts ?? []} svg={svg} size={size} />;
    case "tagline":
      return <Tagline tagline={d.tagline} hero={d.hero} cta={d.cta} size={size} />;
    case "posts":
      return <Social posts={d.posts.map((p) => ({ title: p.title, body: p.body, tags: p.tags ?? [] }))} size={size} />;
    case "checklist":
      return <Checklist items={d.items} size={size} />;
    case "faq":
      return <Faq qs={d.items.map((x) => ({ title: x.q, body: x.a, tags: [] }))} size={size} />;
    case "key_numbers":
      return <KeyNumbers items={d.items} size={size} />;
  }
}

function pick(a: Artifact, text: string, size: VizSize): ReactNode {
  const f = base(a.path);
  const tile = size === "tile";
  if (a.kind === "csv") {
    const econ = economics(text);
    if (econ) return <Economics rows={econ} size={size} />;
    return tile ? <Quiet>Spreadsheet</Quiet> : null;
  }
  if (a.kind === "json") {
    try {
      const v = JSON.parse(text);
      if (Array.isArray(v) && v.every((x) => typeof x === "string")) return <Captions items={v} size={size} />;
    } catch {
      /* not JSON after all */
    }
    return tile ? <Quiet>Data</Quiet> : null;
  }

  // Markdown: detect by content first so live agents' files get the right picture too.
  const sw = swatches(text);
  const svg = svgBlock(text);
  if (sw.length >= 3 || (svg && /brand|logo|palette/i.test(f + text.slice(0, 200)))) return <Brand swatches={sw} fonts={fonts(text)} svg={svg} size={size} />;

  const copy = copyBits(text);
  if (copy.tagline) return <Tagline {...copy} size={size} />;

  const items = checklist(text);
  if (items.length >= 3 && !/^team/.test(f)) return <Checklist items={items} size={size} />;

  const secs = sections(text);
  if (/social|post/.test(f) || (secs.length >= 3 && secs.some((s) => s.tags.length))) {
    if (secs.length) return <Social posts={secs} size={size} />;
  }
  if (/faq|support/.test(f) || (secs.length >= 3 && secs.every((s) => s.title.endsWith("?")))) {
    const qs = secs.filter((s) => s.title.endsWith("?"));
    if (qs.length) return <Faq qs={qs} size={size} />;
  }
  if (/^team|onboard/.test(f) && secs.length) return <Team members={secs} size={size} />;

  if (/report/.test(f)) {
    const nums = keyNumbers(text);
    if (nums.length) return <KeyNumbers items={nums} size={size} />;
  }

  const be = breakEven(text);
  if (be && /pric|econ|financ/.test(f + text.slice(0, 120).toLowerCase())) return <BreakEven n={be.n} unit={be.unit} margin={marginPct(text)} size={size} />;

  const priced = tableBars(text, /price/i);
  if (priced) return <Bars bars={priced} range={priceRange(text)} size={size} color="var(--dept-research)" valueWord="price" />;
  const costed = tableBars(text, /cost|rate|fee/i);
  if (costed) return <Bars bars={costed} range={null} size={size} color="var(--dept-ops)" valueWord="cost per order" />;

  return tile ? <Outline md={text} /> : null;
}

// ───────────────────────────── shared bits

const ease = [0.16, 1, 0.3, 1] as const;

function Quiet({ children }: { children: ReactNode }) {
  return <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--faint)", fontSize: 13 }}>{children}</div>;
}

function StageSkeleton() {
  return (
    <div style={{ padding: 18, display: "grid", gap: 9 }} aria-hidden="true">
      {[70, 92, 54, 80].map((w, i) => (
        <div key={i} className="skeleton" style={{ height: 11, width: `${w}%` }} />
      ))}
    </div>
  );
}

const fmt = (n: number) => (n >= 100 || Number.isInteger(n) ? `$${Math.round(n)}` : `$${n.toFixed(2)}`);

// ───────────────────────────── bars (research prices, shipping costs)

function Bars({ bars, range, size, color, valueWord }: { bars: Bar[]; range: [number, number] | null; size: VizSize; color: string; valueWord: string }) {
  const tile = size === "tile";
  const list = tile ? bars.slice(0, 5) : bars;
  const max = Math.max(...list.map((b) => b.value), range?.[1] ?? 0) * 1.08 || 1;
  const inRange = (v: number) => !!range && v >= range[0] && v <= range[1];
  return (
    <div style={{ padding: tile ? "14px 16px" : "4px 0", display: "grid", gap: tile ? 6 : 9 }}>
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: `minmax(0, ${tile ? "38%" : "34%"}) minmax(0, 1fr) auto`, columnGap: 10, rowGap: tile ? 6 : 9, alignItems: "center" }}>
        {range && (
          <div
            aria-hidden="true"
            style={{
              gridColumn: 2, gridRow: `1 / span ${list.length}`, position: "relative", alignSelf: "stretch", margin: "-4px 0",
            }}
          >
            <motion.div
              initial={{ opacity: 0, scaleY: 0.6 }}
              animate={{ opacity: 1, scaleY: 1 }}
              transition={{ delay: 0.5, duration: 0.6, ease }}
              style={{
                position: "absolute", top: 0, bottom: 0, left: `${(range[0] / max) * 100}%`, width: `${((range[1] - range[0]) / max) * 100}%`,
                background: "color-mix(in oklab, var(--accent) 12%, transparent)", borderLeft: "1px dashed var(--accent)", borderRight: "1px dashed var(--accent)", borderRadius: 3,
              }}
            />
          </div>
        )}
        {list.map((b, i) => (
          <BarRow key={b.label + i} b={b} i={i} max={max} hot={inRange(b.value)} color={color} tile={tile} row={i + 1} />
        ))}
      </div>
      {range && (
        <p style={{ fontSize: tile ? 11.5 : 13, color: "var(--muted)", display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, border: "1px dashed var(--accent)", background: "color-mix(in oklab, var(--accent) 12%, transparent)" }} />
          Going rate <b className="num" style={{ color: "var(--text)", fontWeight: 600 }}>{fmt(range[0])}–{fmt(range[1])}</b>
        </p>
      )}
      {!range && !tile && <p style={{ fontSize: 13, color: "var(--muted)" }}>Bars show {valueWord}.</p>}
    </div>
  );
}

function BarRow({ b, i, max, hot, color, tile, row }: { b: Bar; i: number; max: number; hot: boolean; color: string; tile: boolean; row: number }) {
  return (
    <>
      <span style={{ fontSize: tile ? 12 : 13.5, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", gridColumn: 1, gridRow: row }} title={b.label}>
        {b.label}
        {!tile && b.sub && <span style={{ color: "var(--faint)" }}> · {b.sub}</span>}
      </span>
      <div style={{ gridColumn: 2, gridRow: row, height: tile ? 9 : 12, borderRadius: 99, background: "var(--bg-2)", position: "relative", zIndex: 1 }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${(b.value / max) * 100}%` }}
          transition={{ delay: 0.08 + i * 0.07, duration: 0.8, ease }}
          style={{ height: "100%", borderRadius: 99, background: hot ? "var(--accent)" : color, opacity: hot ? 1 : 0.55 }}
        />
      </div>
      <span className="num" style={{ gridColumn: 3, gridRow: row, fontSize: tile ? 12 : 13.5, fontWeight: hot ? 600 : 500, color: hot ? "var(--accent)" : "var(--muted)", textAlign: "right" }}>{fmt(b.value)}</span>
    </>
  );
}

// ───────────────────────────── unit economics (pricing.csv)

function Economics({ rows, size }: { rows: Econ[]; size: VizSize }) {
  const tile = size === "tile";
  const list = tile ? rows.slice(0, 4) : rows;
  const max = Math.max(...list.map((r) => r.price)) || 1;
  return (
    <div style={{ padding: tile ? "14px 16px" : "4px 0", display: "grid", gap: tile ? 9 : 12 }}>
      {list.map((r, i) => (
        <div key={r.item + i} style={{ display: "grid", gap: 4 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, fontSize: tile ? 12 : 14 }}>
            <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.item}</span>
            <span style={{ flex: 1 }} />
            <span className="num" style={{ color: "var(--muted)" }}>{fmt(r.price)}</span>
            <span className="num" style={{ color: "var(--done-ink)", fontWeight: 600, minWidth: 34, textAlign: "right" }}>{r.margin}%</span>
          </div>
          <div style={{ width: `${(r.price / max) * 100}%`, height: tile ? 8 : 12, borderRadius: 99, background: "var(--bg-2)", overflow: "hidden", display: "flex" }}>
            <motion.div initial={{ width: 0 }} animate={{ width: `${(r.cost / r.price) * 100}%` }} transition={{ delay: 0.1 + i * 0.08, duration: 0.5, ease }} style={{ background: "var(--line-hover)" }} />
            <motion.div initial={{ width: 0 }} animate={{ width: `${(1 - r.cost / r.price) * 100}%` }} transition={{ delay: 0.35 + i * 0.08, duration: 0.7, ease }} style={{ background: "var(--done)" }} />
          </div>
        </div>
      ))}
      <div style={{ display: "flex", gap: 14, fontSize: tile ? 11 : 12.5, color: "var(--muted)" }}>
        <Legend color="var(--line-hover)" word="Unit cost" />
        <Legend color="var(--done)" word="Margin" />
      </div>
    </div>
  );
}

function Legend({ color, word }: { color: string; word: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
      <span style={{ width: 9, height: 9, borderRadius: 3, background: color }} /> {word}
    </span>
  );
}

// ───────────────────────────── break-even (pricing.md)

function BreakEven({ n, unit, margin, size }: { n: number; unit: string; margin: number | null; size: VizSize }) {
  const tile = size === "tile";
  const shown = Math.min(n, tile ? 30 : 60);
  return (
    <div style={{ padding: tile ? "14px 16px" : "4px 0", display: "flex", gap: tile ? 14 : 24, alignItems: "center", height: tile ? "100%" : undefined, boxSizing: "border-box" }}>
      <div style={{ flex: "none" }}>
        <div className="num" style={{ fontSize: tile ? 44 : 64, fontWeight: 600, lineHeight: 1, letterSpacing: "-0.04em", color: "var(--text)" }}>{n}</div>
        <div style={{ fontSize: tile ? 12 : 14, color: "var(--muted)", marginTop: 4, maxWidth: 120 }}>{unit} to break even</div>
        {margin && <span className="pill pill-done" style={{ marginTop: 8, height: 22, fontSize: 12 }}>~{margin}% margin</span>}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: tile ? 5 : 7, alignContent: "center" }} aria-label={`${n} ${unit} to break even`}>
        {Array.from({ length: shown }, (_, i) => (
          <span key={i} className="unit" style={{ animationDelay: `${180 + i * 45}ms`, width: tile ? 13 : 18, height: tile ? 17 : 23 }} />
        ))}
        {n > shown && <span className="num" style={{ fontSize: 12, color: "var(--faint)", alignSelf: "center" }}>+{n - shown}</span>}
      </div>
    </div>
  );
}

// ───────────────────────────── tagline poster (copy.md)

function useTypewriter(text: string, speed = 26) {
  const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [n, setN] = useState(reduced ? text.length : 0);
  useEffect(() => {
    if (reduced) return setN(text.length);
    setN(0);
    const t = window.setInterval(() => setN((x) => (x >= text.length ? (window.clearInterval(t), x) : x + 1)), speed);
    return () => window.clearInterval(t);
  }, [text, speed, reduced]);
  return text.slice(0, n);
}

function Tagline({ tagline = "", hero, cta, size }: { tagline?: string; hero?: string; cta?: string; size: VizSize }) {
  const tile = size === "tile";
  const typed = useTypewriter(tagline);
  return (
    <div className="ink-band" style={{ height: tile ? "100%" : undefined, padding: tile ? "18px 20px" : "30px 34px", borderRadius: tile ? 0 : 14, display: "flex", flexDirection: "column", justifyContent: "center", gap: tile ? 8 : 12, boxSizing: "border-box" }}>
      <p style={{ fontSize: tile ? 23 : 38, fontWeight: 700, letterSpacing: "-0.025em", lineHeight: 1.08, position: "relative", maxWidth: "22ch" }}>
        <span aria-label={tagline}>{typed}</span>
        <span className="caret" aria-hidden="true" />
      </p>
      <svg viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden="true" style={{ width: tile ? 120 : 200, height: tile ? 7 : 10, display: "block", marginTop: -4 }}>
        <path className="swash" d="M2 7 C 50 2, 120 2, 198 5" fill="none" stroke="var(--accent)" strokeWidth="3.2" strokeLinecap="round" />
      </svg>
      {hero && <p style={{ fontSize: tile ? 12.5 : 16, lineHeight: 1.45, opacity: 0.72, maxWidth: "52ch", display: "-webkit-box", WebkitLineClamp: tile ? 2 : 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{hero}</p>}
      {cta && (
        <span style={{ alignSelf: "flex-start", marginTop: 2, fontSize: tile ? 12 : 14, fontWeight: 600, padding: tile ? "4px 11px" : "7px 16px", borderRadius: 99, background: "var(--accent)", color: "var(--accent-ink)" }}>{cta}</span>
      )}
    </div>
  );
}

function Captions({ items, size }: { items: string[]; size: VizSize }) {
  const tile = size === "tile";
  return (
    <div className="ink-band" style={{ height: tile ? "100%" : undefined, padding: tile ? 16 : 28, borderRadius: tile ? 0 : 14, display: "flex", flexDirection: "column", justifyContent: "center", gap: 8, boxSizing: "border-box" }}>
      {items.slice(0, 4).map((c, i) => (
        <motion.span key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.12, duration: 0.5, ease }} style={{ alignSelf: "flex-start", fontSize: tile ? 13 : 16, fontWeight: 600, padding: "5px 11px", borderRadius: 8, background: "rgba(255,255,255,.08)", display: "inline-flex", gap: 8, alignItems: "center" }}>
          <span className="num" style={{ fontSize: 11, opacity: 0.6 }}>0{i + 1}</span> {c}
        </motion.span>
      ))}
    </div>
  );
}

// ───────────────────────────── brand (brand.md)

function svgSrc(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function Brand({ swatches: sw, fonts: fs, svg, size }: { swatches: Swatch[]; fonts: { role: string; family: string }[]; svg: string | null; size: VizSize }) {
  const tile = size === "tile";
  const list = sw.slice(0, tile ? 5 : 8);
  return (
    <div style={{ display: "flex", height: tile ? "100%" : undefined, gap: tile ? 0 : 20, flexWrap: tile ? "nowrap" : "wrap" }}>
      <div className={`chips${tile ? " chips-tile" : ""}`} style={{ flex: tile ? "1 1 auto" : "2 1 380px", display: "flex", minHeight: tile ? undefined : 200, borderRadius: tile ? 0 : 12, overflow: "hidden" }}>
        {list.map((s, i) => (
          <motion.div
            key={s.hex}
            className="chip"
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ delay: 0.05 + i * 0.07, duration: 0.6, ease }}
            title={[s.name, s.hex, s.role].filter(Boolean).join(" · ")}
            style={{ background: s.hex, color: readable(s.hex), padding: tile ? "8px 7px" : "12px 12px" }}
          >
            {s.name && <span style={{ fontSize: tile ? 10.5 : 13, fontWeight: 600, lineHeight: 1.15 }}>{s.name}</span>}
            <span className="num hex" style={{ fontSize: tile ? 10 : 12, opacity: 0.8 }}>{s.hex}</span>
            {!tile && s.role && <span style={{ fontSize: 12, opacity: 0.75, lineHeight: 1.3, marginTop: 2 }}>{s.role}</span>}
          </motion.div>
        ))}
      </div>
      {(svg || fs.length > 0) && (
        <div style={{ flex: tile ? "0 0 34%" : "1 1 220px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: tile ? 6 : 12, padding: tile ? 10 : 16, background: "var(--panel)", borderRadius: tile ? 0 : 12, border: tile ? undefined : "1px solid var(--line)" }}>
          {svg && <motion.img initial={{ rotate: -8, scale: 0.7, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} transition={{ delay: 0.35, duration: 0.7, ease }} src={svgSrc(svg)} alt="Logo" style={{ width: tile ? 54 : 96, height: tile ? 54 : 96, objectFit: "contain", background: "#fbf6ef", borderRadius: 12, padding: 6 }} />}
          {fs.slice(0, 2).map((f) => (
            <div key={f.role} style={{ textAlign: "center", lineHeight: 1.1 }}>
              <span style={{ fontSize: tile ? 18 : 28, fontWeight: 600, fontFamily: /head|display|title/i.test(f.role) ? "Georgia, 'Times New Roman', serif" : "var(--font-sans)" }}>Aa</span>
              <span style={{ display: "block", fontSize: tile ? 10.5 : 12.5, color: "var(--muted)" }}>{f.family}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function readable(hex: string) {
  const h = hex.length === 4 ? hex.replace(/#(.)(.)(.)/, "#$1$1$2$2$3$3") : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 ? "#1b1419" : "#fbf6ef";
}

// ───────────────────────────── social (social-posts.md)

const FORMAT_ICON = [
  { re: /reel|video|tiktok/i, Icon: Clapperboard },
  { re: /carousel/i, Icon: Images },
  { re: /story/i, Icon: Layers },
];

function postMeta(title: string) {
  const parts = title.split(/\s*[·|—–]\s*/);
  const day = parts.length > 1 ? parts[0] : "";
  const format = parts.find((p) => FORMAT_ICON.some((f) => f.re.test(p))) ?? (parts.length > 2 ? parts[1] : "Post");
  const name = parts[parts.length - 1];
  const Icon = FORMAT_ICON.find((f) => f.re.test(format))?.Icon ?? Sparkle;
  return { day, format, name, Icon };
}

function Social({ posts, size }: { posts: Section[]; size: VizSize }) {
  const tile = size === "tile";
  if (tile) {
    const list = posts.slice(0, 5);
    const mid = (list.length - 1) / 2;
    return (
      <div className="fan" style={{ height: "100%", position: "relative" }}>
        {list.map((p, i) => {
          const m = postMeta(p.title);
          const off = i - mid;
          return (
            <div key={i} className="fan-card" style={{ ["--off" as string]: off, zIndex: 10 - Math.abs(Math.round(off)), animationDelay: `${i * 70}ms` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10.5, color: "var(--dept-marketing)", fontWeight: 600 }}>
                <m.Icon size={11} /> {m.day || m.format}
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 650, marginTop: 4, lineHeight: 1.2 }}>{m.name}</div>
              <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 3, lineHeight: 1.3, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{p.body}</div>
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 12 }}>
      {posts.map((p, i) => {
        const m = postMeta(p.title);
        return (
          <motion.article key={i} initial={{ opacity: 0, y: 14, rotate: i % 2 ? 1.5 : -1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ delay: i * 0.07, duration: 0.55, ease }} className="card" style={{ padding: 14, boxShadow: "var(--shadow-2)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: "var(--dept-marketing)" }}>
              <m.Icon size={14} /> {m.day}
              <span style={{ marginLeft: "auto", color: "var(--faint)", fontWeight: 500 }}>{m.format}</span>
            </div>
            <h4 style={{ margin: "8px 0 0", fontSize: 15.5, fontWeight: 700 }}>{m.name}</h4>
            <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 4, lineHeight: 1.45 }}>{p.body}</p>
            {p.tags.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 10 }}>
                {p.tags.slice(0, 4).map((t) => (
                  <span key={t} style={{ fontSize: 11.5, color: "var(--accent)", background: "var(--accent-soft)", borderRadius: 6, padding: "1px 6px" }}>{t}</span>
                ))}
              </div>
            )}
          </motion.article>
        );
      })}
    </div>
  );
}

// ───────────────────────────── checklist (compliance.md)

function Checklist({ items, size }: { items: { text: string; done: boolean }[]; size: VizSize }) {
  const tile = size === "tile";
  const done = items.filter((i) => i.done).length;
  const list = tile ? [...items.filter((i) => !i.done).slice(0, 2), ...items.filter((i) => i.done)].slice(0, 4) : items;
  return (
    <div style={{ padding: tile ? "13px 16px" : "4px 0", display: "grid", gap: tile ? 7 : 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ fontSize: tile ? 12.5 : 15, fontWeight: 650 }}>
          <span className="num" style={{ color: "var(--done-ink)" }}>{done}</span> of <span className="num">{items.length}</span> covered
        </span>
        <div style={{ display: "flex", gap: 3, flex: 1, maxWidth: tile ? 140 : 260 }} aria-hidden="true">
          {items.map((it, i) => (
            <span key={i} className={`seg${it.done ? " on" : ""}`} style={{ animationDelay: `${120 + i * 90}ms` }} />
          ))}
        </div>
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: tile ? 5 : 8 }}>
        {list.map((it, i) => (
          <li key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: tile ? 12 : 14.5, color: it.done ? "var(--text)" : "var(--muted)", lineHeight: 1.35 }}>
            <span className={`cbox${it.done ? " on" : ""}`} style={{ animationDelay: `${200 + i * 110}ms` }}>
              {it.done && (
                <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
                  <path className="check-path" style={{ animationDelay: `${260 + i * 110}ms` }} d="M3.5 8.5 L6.5 11.5 L12.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            <span style={{ flex: 1, minWidth: 0, ...(tile ? { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } : {}) }}>{it.text}</span>
            {!it.done && <span className="pill pill-warn" style={{ height: tile ? 18 : 22, fontSize: tile ? 10.5 : 12, flex: "none" }}>To do</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ───────────────────────────── FAQ (faq.md)

function Faq({ qs, size }: { qs: Section[]; size: VizSize }) {
  const tile = size === "tile";
  const list = tile ? qs.slice(0, 3) : qs;
  return (
    <div style={{ padding: tile ? "12px 16px" : "4px 0", display: "flex", flexDirection: "column", gap: tile ? 6 : 12 }}>
      {list.map((q, i) => (
        <motion.div key={i} initial={{ opacity: 0, y: 8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.1 + i * 0.18, duration: 0.45, ease }} style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: tile ? 12 : 14.5, fontWeight: 600, padding: tile ? "5px 10px" : "8px 13px", borderRadius: "12px 12px 12px 3px", background: "var(--bg-2)", maxWidth: "100%" }}>
            <MessageCircleQuestion size={tile ? 12 : 15} color="var(--dept-ops)" style={{ flex: "none" }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: tile ? "nowrap" : "normal" }}>{q.title}</span>
          </span>
          {!tile && <span style={{ alignSelf: "flex-end", fontSize: 14, lineHeight: 1.45, padding: "8px 13px", borderRadius: "12px 12px 3px 12px", background: "var(--accent-soft)", maxWidth: "80%" }}>{q.body}</span>}
        </motion.div>
      ))}
      {tile && qs.length > 3 && <span style={{ fontSize: 11.5, color: "var(--faint)" }}>+{qs.length - 3} more answers</span>}
    </div>
  );
}

// ───────────────────────────── team (team.md)

function Team({ members, size }: { members: Section[]; size: VizSize }) {
  const tile = size === "tile";
  const list = members.slice(0, tile ? 6 : 12);
  return (
    <div style={{ padding: tile ? "16px" : "4px 0", display: "flex", flexWrap: "wrap", gap: tile ? 10 : 16, alignContent: "center", justifyContent: tile ? "center" : "flex-start", height: tile ? "100%" : undefined, boxSizing: "border-box" }}>
      {list.map((m, i) => {
        const [name, title] = m.title.split(/,\s*/);
        return (
          <motion.div key={i} initial={{ opacity: 0, y: 10, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: i * 0.07, type: "spring", stiffness: 380, damping: 22 }} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: tile ? 64 : 96, textAlign: "center" }}>
            <Avatar seed={name} color="var(--dept-people)" size={tile ? 34 : 48} />
            <span style={{ fontSize: tile ? 11.5 : 13.5, fontWeight: 650, marginTop: 4 }}>{name}</span>
            {title && <span style={{ fontSize: tile ? 10 : 12, color: "var(--muted)", lineHeight: 1.2 }}>{title}</span>}
          </motion.div>
        );
      })}
    </div>
  );
}

// ───────────────────────────── report key numbers

function KeyNumbers({ items, size }: { items: string[]; size: VizSize }) {
  const tile = size === "tile";
  return (
    <div style={{ padding: tile ? "14px 16px" : "4px 0", display: "grid", gridTemplateColumns: tile ? "1fr" : "repeat(auto-fill, minmax(200px, 1fr))", gap: tile ? 7 : 12, alignContent: "center", height: tile ? "100%" : undefined, boxSizing: "border-box" }}>
      {items.map((t, i) => {
        const parts = t.split(/\*\*([^*]+)\*\*/);
        return (
          <motion.div key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.1, duration: 0.5, ease }} style={{ display: "flex", gap: 9, alignItems: "baseline", fontSize: tile ? 12.5 : 14.5, color: "var(--muted)" }}>
            <Tag size={tile ? 12 : 14} color="var(--accent)" style={{ flex: "none", alignSelf: "center" }} />
            <span>
              {parts.map((p, j) =>
                j % 2 ? (
                  <b key={j} className="num" style={{ color: "var(--text)", fontSize: tile ? 14 : 17, fontWeight: 600 }}>{p}</b>
                ) : (
                  <span key={j}>{p}</span>
                ),
              )}
            </span>
          </motion.div>
        );
      })}
    </div>
  );
}

// ───────────────────────────── generic document

function Outline({ md }: { md: string }) {
  const o = outline(md);
  return (
    <div className="paper" style={{ height: "100%", padding: "14px 18px", boxSizing: "border-box", overflow: "hidden" }}>
      {o.title && <p style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.25 }}>{o.title}</p>}
      <ul style={{ margin: "7px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 4 }}>
        {o.points.map((p, i) => (
          <li key={i} style={{ fontSize: 12, color: "var(--muted)", display: "flex", gap: 7, lineHeight: 1.35 }}>
            <span style={{ width: 5, height: 5, borderRadius: 9, background: "var(--accent)", marginTop: 6, flex: "none" }} />
            <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{p}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ───────────────────────────── site + video thumbnails

function SiteThumb({ url, title }: { url: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const scale = w / 1280;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", padding: "12px 14px 0", boxSizing: "border-box" }}>
      <div style={{ flex: 1, minHeight: 0, borderRadius: "10px 10px 0 0", overflow: "hidden", boxShadow: "var(--shadow-2)", border: "1px solid var(--line)", borderBottom: 0, display: "flex", flexDirection: "column", background: "var(--panel)" }}>
        <div style={{ height: 20, flex: "none", display: "flex", alignItems: "center", gap: 4, padding: "0 8px", borderBottom: "1px solid var(--line)" }}>
          {[0, 1, 2].map((i) => (
            <span key={i} style={{ width: 6, height: 6, borderRadius: 9, background: "var(--line-2)" }} />
          ))}
          <span className="num" style={{ fontSize: 9.5, color: "var(--faint)", marginLeft: 6, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{title.toLowerCase().replace(/\s+/g, "-")}.site</span>
        </div>
        <div ref={box} className="site-scroll" style={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden", background: "#fff" }}>
          {w > 0 && (
            <iframe
              title={`${title} preview`}
              src={url}
              tabIndex={-1}
              loading="lazy"
              sandbox=""
              style={{ position: "absolute", top: 0, left: 0, width: 1280, height: 1600, border: 0, transform: `scale(${scale})`, transformOrigin: "0 0", pointerEvents: "none" }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function VideoThumb({ url }: { url: string }) {
  return (
    <div style={{ position: "relative", height: "100%", background: "#000" }}>
      <video src={url} muted loop autoPlay playsInline style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      <span style={{ position: "absolute", left: 10, bottom: 10, width: 28, height: 28, borderRadius: 99, display: "grid", placeItems: "center", background: "var(--accent)", color: "var(--accent-ink)" }}>
        <Play size={13} fill="currentColor" />
      </span>
    </div>
  );
}

