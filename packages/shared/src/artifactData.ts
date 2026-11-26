// Structured data an agent can attach to a deliverable (submit_artifact `data`). The UI draws it
// directly; without it the UI falls back to reading the Markdown/CSV. Keep shapes small and flat
// so cheap models fill them reliably.
import { z } from "zod";

const label = z.string().min(1).max(80);
const money = z.number().finite().min(0).max(1_000_000);

export const ArtifactDataSchema = z.discriminatedUnion("type", [
  /** Competitor or market prices (research). */
  z.object({ type: z.literal("price_bars"), items: z.array(z.object({ label, value: money, note: z.string().max(80).optional() })).min(2).max(10), range: z.tuple([money, money]).optional() }),
  /** Costs per order or per unit (ops, shipping). */
  z.object({ type: z.literal("cost_bars"), items: z.array(z.object({ label, value: money, note: z.string().max(80).optional() })).min(2).max(10) }),
  /** Unit economics per product (pricing). */
  z.object({
    type: z.literal("economics"),
    items: z.array(z.object({ item: label, cost: money, price: money })).min(1).max(10),
    breakEven: z.object({ units: z.number().int().min(1).max(5000), unit: z.string().max(24) }).optional(),
  }),
  /** Brand palette and fonts. */
  z.object({
    type: z.literal("palette"),
    colors: z.array(z.object({ hex: z.string().regex(/^#[0-9a-fA-F]{6}$/), name: z.string().max(40).optional(), role: z.string().max(60).optional() })).min(2).max(8),
    fonts: z.array(z.object({ role: z.string().max(20), family: z.string().max(40) })).max(3).optional(),
  }),
  /** Tagline, hero line and call to action (copy). */
  z.object({ type: z.literal("tagline"), tagline: z.string().min(1).max(120), hero: z.string().max(200).optional(), cta: z.string().max(60).optional() }),
  /** Social posts (launch plan). */
  z.object({ type: z.literal("posts"), posts: z.array(z.object({ title: label, body: z.string().max(400), tags: z.array(z.string().max(30)).max(8).optional() })).min(1).max(10) }),
  /** A checklist (legal, launch). */
  z.object({ type: z.literal("checklist"), items: z.array(z.object({ text: z.string().min(1).max(200), done: z.boolean() })).min(1).max(15) }),
  /** Questions and answers (support). */
  z.object({ type: z.literal("faq"), items: z.array(z.object({ q: z.string().min(1).max(160), a: z.string().max(400) })).min(1).max(10) }),
  /** Headline numbers (launch report). */
  z.object({ type: z.literal("key_numbers"), items: z.array(z.string().min(1).max(80)).min(1).max(4) }),
]);

export type ArtifactData = z.infer<typeof ArtifactDataSchema>;
export type ArtifactDataType = ArtifactData["type"];

/** One-line shape description per type, for prompts. */
export const ARTIFACT_DATA_HINT: Record<ArtifactDataType, string> = {
  price_bars: '{"type":"price_bars","items":[{"label":"Brand A","value":24,"note":"8 oz soy"}],"range":[20,28]}',
  cost_bars: '{"type":"cost_bars","items":[{"label":"Box + padding","value":2.4}]}',
  economics: '{"type":"economics","items":[{"item":"8 oz candle","cost":6.1,"price":24}],"breakEven":{"units":15,"unit":"candles"}}',
  palette: '{"type":"palette","colors":[{"hex":"#2B2118","name":"Ember","role":"text"}],"fonts":[{"role":"heading","family":"Fraunces"}]}',
  tagline: '{"type":"tagline","tagline":"…","hero":"…","cta":"Shop the first batch"}',
  posts: '{"type":"posts","posts":[{"title":"Day 1 · Reel · Pour day","body":"…","tags":["#soycandles"]}]}',
  checklist: '{"type":"checklist","items":[{"text":"Warning label on every jar","done":false}]}',
  faq: '{"type":"faq","items":[{"q":"How long does it burn?","a":"About 40 hours."}]}',
  key_numbers: '{"type":"key_numbers","items":["$24 per candle","62% margin"]}',
};

/** Which data shape each role's main deliverable should carry. */
export const ROLE_DATA_TYPE: Record<string, ArtifactDataType> = {
  market_analyst: "price_bars",
  cfo: "economics",
  copywriter: "tagline",
  designer: "palette",
  social_media: "posts",
  legal: "checklist",
  support: "faq",
  ops_manager: "cost_bars",
  editor: "key_numbers",
};

/** Parse an agent-supplied value (object or JSON string). Returns null + reason when it doesn't fit. */
export function parseArtifactData(raw: unknown): { data: ArtifactData | null; error?: string } {
  if (raw === undefined || raw === null || raw === "") return { data: null };
  let v = raw;
  if (typeof raw === "string") {
    try {
      v = JSON.parse(raw);
    } catch {
      return { data: null, error: "data is not valid JSON" };
    }
  }
  const r = ArtifactDataSchema.safeParse(v);
  if (r.success) return { data: r.data };
  return { data: null, error: r.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "data"}: ${i.message}`).join("; ") };
}
