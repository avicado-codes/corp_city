// Read structure out of deliverables so they can be drawn, not just printed. Everything here is
// tolerant: live agents write freely, so each parser returns null when the shape isn't there and the
// caller falls back to a plainer view.

export interface Table { head: string[]; rows: string[][] }

const clean = (s: string) => s.replace(/\*\*|__|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();

export function mdTables(md: string): Table[] {
  const out: Table[] = [];
  let cur: string[][] = [];
  const flush = () => {
    if (cur.length >= 2) out.push({ head: cur[0], rows: cur.slice(1) });
    cur = [];
  };
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("|")) {
      flush();
      continue;
    }
    const cells = line.replace(/^\||\|$/g, "").split("|").map(clean);
    if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
    cur.push(cells);
  }
  flush();
  return out;
}

export function money(s: string): number | null {
  const m = /[$€£₹]\s?(\d[\d,]*(?:\.\d+)?)/.exec(s) ?? /^\s*(\d[\d,]*(?:\.\d+)?)\s*$/.exec(s);
  return m ? parseFloat(m[1].replace(/,/g, "")) : null;
}

export function parseCsv(text: string): string[][] {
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

export interface Bar { label: string; value: number; sub?: string; note?: string }

/** Bars from the first Markdown table that has a money column matching `col`. */
export function tableBars(md: string, col: RegExp = /price|cost/i): Bar[] | null {
  for (const t of mdTables(md)) {
    const vi = t.head.findIndex((h) => col.test(h));
    if (vi < 0) continue;
    const bars = t.rows
      .map((r) => ({ label: r[0] ?? "", value: money(r[vi] ?? "") ?? NaN, sub: t.head.length > 2 && vi !== 1 ? r[1] : undefined, note: r[t.head.length - 1] !== r[vi] ? r[t.head.length - 1] : undefined }))
      .filter((b) => b.label && Number.isFinite(b.value));
    if (bars.length >= 2) return bars;
  }
  return null;
}

/** "$20–$28" or "$20-28": the first stated range. */
export function priceRange(md: string): [number, number] | null {
  const m = /\$(\d+(?:\.\d+)?)\s*(?:–|-|to)\s*\$?(\d+(?:\.\d+)?)/.exec(md);
  return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
}

export interface Econ { item: string; cost: number; price: number; margin: number }

export function economics(csv: string): Econ[] | null {
  const [head, ...rows] = parseCsv(csv);
  if (!head) return null;
  const find = (re: RegExp) => head.findIndex((h) => re.test(h));
  const ci = find(/cost/i);
  const pi = find(/price/i);
  if (ci < 0 || pi < 0) return null;
  const mi = find(/margin/i);
  const out = rows
    .map((r) => {
      const cost = money(r[ci] ?? "") ?? NaN;
      const price = money(r[pi] ?? "") ?? NaN;
      const m = mi >= 0 ? parseFloat(r[mi]) : NaN;
      return { item: r[0], cost, price, margin: Number.isFinite(m) ? m : Math.round((1 - cost / price) * 100) };
    })
    .filter((x) => x.item && Number.isFinite(x.cost) && Number.isFinite(x.price) && x.price > 0);
  return out.length ? out : null;
}

/** "break-even is 15 candles": a count of things, never a money amount. */
export function breakEven(md: string): { n: number; unit: string } | null {
  const text = md.replace(/\*\*|__/g, "");
  for (const sentence of text.split(/(?<=[.!?\n])\s+/)) {
    if (!/break[- ]?even/i.test(sentence)) continue;
    const re = /(^|[^$€£₹\d.,])(\d{1,4})\s+([a-z]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sentence))) {
      const unit = m[3].toLowerCase();
      if (/^(percent|days?|weeks?|months?|years?|hours?|oz|g|ml|x|to|and|or)$/.test(unit)) continue;
      const n = parseInt(m[2], 10);
      if (n > 0 && n <= 500) return { n, unit };
    }
  }
  return null;
}

export function marginPct(md: string): number | null {
  const m = /(\d{2})\s*%\s*(?:gross\s*)?margin|margin[^0-9]{0,20}(\d{2})\s*%/i.exec(md.replace(/\*\*/g, ""));
  return m ? parseInt(m[1] ?? m[2], 10) : null;
}

export interface Swatch { hex: string; name?: string; role?: string }

export function swatches(md: string): Swatch[] {
  const out: Swatch[] = [];
  const seen = new Set<string>();
  const body = md.replace(/```[\s\S]*?```/g, "");
  for (const line of body.split("\n")) {
    const re = /#([0-9a-f]{6}|[0-9a-f]{3})\b/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      const hex = `#${m[1].toUpperCase()}`;
      if (seen.has(hex)) continue;
      seen.add(hex);
      const name = /\*\*([^*]+)\*\*/.exec(line)?.[1];
      const role = /[:—–-]\s*([^:—–]+)$/.exec(clean(line))?.[1]?.trim();
      out.push({ hex, name, role: role && !role.includes("#") ? role : undefined });
    }
  }
  return out;
}

export function fonts(md: string): { role: string; family: string }[] {
  const out: { role: string; family: string }[] = [];
  for (const line of md.split("\n")) {
    const m = /^\s*[-*]\s*\*\*(head\w*|body|display|text|titles?)\b[^*]*\*\*\s*:?\s*([^,.(—–]+)/i.exec(line);
    if (m) out.push({ role: m[1].replace(/s$/, ""), family: m[2].trim() });
  }
  return out;
}

export function svgBlock(md: string): string | null {
  const m = /```(?:svg|xml|html)?\s*(<svg[\s\S]*?<\/svg>)\s*```/i.exec(md) ?? /(<svg[\s\S]*?<\/svg>)/i.exec(md);
  return m ? m[1] : null;
}

export function checklist(md: string): { text: string; done: boolean }[] {
  const out: { text: string; done: boolean }[] = [];
  for (const line of md.split("\n")) {
    const m = /^\s*[-*]\s*\[([ xX✓])\]\s*(.+)$/.exec(line);
    if (m) out.push({ done: m[1] !== " ", text: clean(m[2]) });
  }
  return out;
}

export interface Section { title: string; body: string; tags: string[] }

export function sections(md: string, level = 3): Section[] {
  const mark = "#".repeat(level) + " ";
  const parts = md.split("\n");
  const out: Section[] = [];
  let cur: Section | null = null;
  for (const line of parts) {
    if (line.startsWith(mark)) {
      if (cur) out.push(cur);
      cur = { title: clean(line.slice(mark.length)), body: "", tags: [] };
    } else if (/^#{1,6} /.test(line)) {
      if (cur) out.push(cur);
      cur = null;
    } else if (cur) {
      const tags = line.match(/#[a-z][\w]+/gi);
      if (tags && /hashtag|tags/i.test(line)) cur.tags.push(...tags);
      else if (line.trim()) cur.body += (cur.body ? " " : "") + clean(line);
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function copyBits(md: string): { tagline?: string; hero?: string; cta?: string } {
  const pick = (re: RegExp) => clean(re.exec(md)?.[1] ?? "") || undefined;
  return {
    tagline: pick(/\*\*tagline:?\*\*:?\s*(.+)/i) ?? pick(/^tagline:\s*(.+)$/im),
    hero: pick(/\*\*hero(?: line)?:?\*\*:?\s*(.+)/i),
    cta: pick(/\*\*call to action:?\*\*:?\s*(.+)/i) ?? pick(/\*\*cta:?\*\*:?\s*(.+)/i),
  };
}

/** "- **$22–24** singles" style bullets under a heading that mentions numbers. */
export function keyNumbers(md: string): string[] {
  const block = /##\s*key numbers\s*\n([\s\S]*?)(?:\n## |\n# |$)/i.exec(md)?.[1];
  if (!block) return [];
  return block.split("\n").filter((l) => /^\s*[-*]\s/.test(l)).map((l) => l.replace(/^\s*[-*]\s*/, "").trim()).slice(0, 4);
}

export function outline(md: string): { title: string; points: string[] } {
  const title = clean(/^#\s+(.+)$/m.exec(md)?.[1] ?? "");
  const points = md
    .split("\n")
    .filter((l) => /^\s*([-*]|\d+\.)\s+/.test(l))
    .map((l) => clean(l.replace(/^\s*([-*]|\d+\.)\s+(\[[ xX]\]\s*)?/, "")))
    .filter(Boolean)
    .slice(0, 4);
  if (points.length) return { title, points };
  const para = md.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !l.startsWith("|"));
  return { title, points: para.slice(0, 3).map(clean) };
}
