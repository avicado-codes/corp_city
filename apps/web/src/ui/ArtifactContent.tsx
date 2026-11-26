import { useEffect, useMemo, useState } from "react";
import { BarChart3, Braces, Clapperboard, FileText, Globe, Image as ImageIcon, type LucideIcon } from "lucide-react";
import type { Artifact, ArtifactKind } from "@corp/shared";
import { fileUrl } from "../lib/api";
import { Markdown } from "./Markdown";

export const KIND_ICON: Record<ArtifactKind, LucideIcon> = {
  markdown: FileText,
  csv: BarChart3,
  json: Braces,
  video: Clapperboard,
  site: Globe,
  image: ImageIcon,
};

export const KIND_WORD: Record<ArtifactKind, string> = {
  markdown: "Document",
  csv: "Spreadsheet",
  json: "Data",
  video: "Video",
  site: "Website",
  image: "Image",
};

/** Renders a deliverable from the session workspace. */
/** `bare` drops the screen padding (used for the printed PDF copy). */
export function ArtifactContent({ runId, a, bare }: { runId: string; a: Artifact; bare?: boolean }) {
  const url = fileUrl(runId, a.path);
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const needsText = a.kind === "markdown" || a.kind === "csv" || a.kind === "json";
  useEffect(() => {
    if (!needsText) return;
    setText(null);
    setErr(null);
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${r.status}`))))
      .then(setText)
      .catch(() => setErr("Couldn't load this file from the session workspace. It may have been moved; try reloading."));
  }, [url, needsText, a.id]);

  // Agent-written HTML: sandboxed without allow-same-origin, so its scripts can't reach this app's
  // storage (e.g. a remembered API key) even though it's served from the same host.
  if (a.kind === "site") return <iframe title={a.title} src={url} sandbox="allow-scripts allow-popups allow-forms" style={{ width: "100%", height: "100%", minHeight: 560, border: 0, display: "block", background: "#fff" }} />;
  if (a.kind === "image") return <img src={url} alt={a.title} style={{ maxWidth: "100%", display: "block", margin: "0 auto" }} />;
  if (a.kind === "video") return <video src={url} controls style={{ width: "100%", display: "block", background: "#000" }} />;
  if (err) return <p style={{ padding: 30, color: "var(--err)" }}>{err}</p>;
  if (text === null)
    return (
      <div style={{ padding: 30, display: "grid", gap: 10 }} aria-busy="true">
        {[80, 95, 60, 88].map((w, i) => (
          <div key={i} className="skeleton" style={{ height: 14, width: `${w}%` }} />
        ))}
      </div>
    );
  if (a.kind === "csv") return <CsvTable text={text} bare={bare} />;
  if (a.kind === "json")
    return <pre className="num" style={{ margin: 0, padding: bare ? 0 : "22px 28px", fontSize: 13, whiteSpace: "pre-wrap" }}>{pretty(text)}</pre>;
  if (bare) return <Markdown text={text} />;
  return (
    <div style={{ padding: "28px 36px 40px", maxWidth: 760 }}>
      <Markdown text={text} />
    </div>
  );
}

function pretty(t: string) {
  try {
    return JSON.stringify(JSON.parse(t), null, 2);
  } catch {
    return t;
  }
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

function CsvTable({ text, bare }: { text: string; bare?: boolean }) {
  const rows = useMemo(() => parseCsv(text), [text]);
  const [head, ...body] = rows;
  const numeric = (v: string) => /^[-$€£₹]?\s?\d[\d,.]*%?$/.test(v.trim());
  return (
    <div style={{ padding: bare ? 0 : "24px 30px", overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead>
          <tr>
            {head?.map((h, i) => (
              <th key={i} style={{ textAlign: "left", padding: "8px 12px", color: "var(--muted)", fontWeight: 600, borderBottom: "1px solid var(--line-2)" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((r, i) => (
            <tr key={i} style={{ borderBottom: "1px solid var(--line)" }}>
              {r.map((c, j) => (
                <td key={j} className={numeric(c) ? "num" : undefined} style={{ padding: "9px 12px", textAlign: numeric(c) ? "right" : "left" }}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
