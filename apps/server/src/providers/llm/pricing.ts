// List prices (USD per million tokens) used to estimate spend for direct API runs, so the session
// budget and the Costs page work for every vendor. Override with PRICE_IN / PRICE_OUT if your
// model isn't listed or prices change. OpenRouter reports the exact cost itself.
// Groq prices are its published per-model rates as of late 2026; check console.groq.com/pricing.
import type { Vendor } from "@corp/shared";
import type { Usage } from "./types.ts";

interface Price {
  in: number;
  out: number;
  /** Multipliers on `in` for cached reads and cache writes. */
  read: number;
  write: number;
}

const TABLE: { vendor: Vendor; re: RegExp; p: Price }[] = [
  { vendor: "anthropic", re: /haiku-5/, p: { in: 0.1, out: 0.5, read: 0.1, write: 1.25 } },
  { vendor: "anthropic", re: /sonnet-5/, p: { in: 2, out: 10, read: 0.1, write: 1.25 } },
  { vendor: "anthropic", re: /opus-5-5/, p: { in: 4, out: 20, read: 0.1, write: 1.25 } },
  { vendor: "anthropic", re: /haiku/, p: { in: 1, out: 5, read: 0.1, write: 1.25 } },
  { vendor: "anthropic", re: /sonnet/, p: { in: 3, out: 15, read: 0.1, write: 1.25 } },
  { vendor: "anthropic", re: /opus/, p: { in: 5, out: 25, read: 0.1, write: 1.25 } },
  { vendor: "gemini", re: /flash-lite/, p: { in: 0.1, out: 0.4, read: 0.25, write: 1 } },
  { vendor: "gemini", re: /flash/, p: { in: 0.3, out: 2.5, read: 0.25, write: 1 } },
  { vendor: "gemini", re: /pro/, p: { in: 1.25, out: 10, read: 0.25, write: 1 } },
  { vendor: "openai", re: /nano/, p: { in: 0.05, out: 0.4, read: 0.1, write: 1 } },
  { vendor: "openai", re: /gpt-4o-mini/, p: { in: 0.15, out: 0.6, read: 0.5, write: 1 } },
  { vendor: "openai", re: /gpt-4\.1-mini/, p: { in: 0.4, out: 1.6, read: 0.25, write: 1 } },
  { vendor: "openai", re: /mini/, p: { in: 0.25, out: 2, read: 0.1, write: 1 } },
  { vendor: "openai", re: /gpt-5/, p: { in: 1.25, out: 10, read: 0.1, write: 1 } },
  { vendor: "openai", re: /gpt-4\.1/, p: { in: 2, out: 8, read: 0.25, write: 1 } },
  { vendor: "groq", re: /gpt-oss-120b/, p: { in: 0.15, out: 0.6, read: 0.5, write: 1 } },
  { vendor: "groq", re: /gpt-oss-20b/, p: { in: 0.075, out: 0.3, read: 0.5, write: 1 } },
  { vendor: "groq", re: /kimi-k2/, p: { in: 1, out: 3, read: 0.5, write: 1 } },
  { vendor: "groq", re: /llama-3\.3-70b/, p: { in: 0.59, out: 0.79, read: 1, write: 1 } },
  { vendor: "groq", re: /8b-instant/, p: { in: 0.05, out: 0.08, read: 1, write: 1 } },
  { vendor: "groq", re: /./, p: { in: 0.2, out: 0.6, read: 1, write: 1 } },
];

const FALLBACK: Price = { in: 1, out: 4, read: 0.25, write: 1 };

function priceFor(vendor: Vendor, model: string): Price {
  const envIn = Number(process.env.PRICE_IN);
  const envOut = Number(process.env.PRICE_OUT);
  if (envIn > 0 && envOut > 0) return { in: envIn, out: envOut, read: 0.25, write: 1 };
  return TABLE.find((r) => r.vendor === vendor && r.re.test(model))?.p ?? FALLBACK;
}

export function costOf(vendor: Vendor, model: string, u: Usage): number {
  if (u.costUsd !== undefined) return u.costUsd;
  let p = priceFor(vendor, model);
  // Haiku 5.5 costs 5x more once a request passes 100K input tokens: one more reason to keep
  // prompts to digests.
  if (vendor === "anthropic" && /haiku-5/.test(model) && u.input + u.cacheRead + u.cacheWrite > 100_000) p = { ...p, in: 0.5, out: 2.5 };
  return (u.input * p.in + u.cacheRead * p.in * p.read + u.cacheWrite * p.in * p.write + u.output * p.out) / 1e6;
}
