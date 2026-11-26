// Which engine a pasted key selects. Shared so the New session page can label the key as you type.
import type { Vendor } from "./domain.ts";

/** Typing this instead of a key runs headless Claude Code on the server machine (its own login). */
export const LOCAL_CLAUDE = "claude -p";

export type KeyKind = { engine: "local" } | { engine: "api"; vendor: Vendor };

export const VENDOR_LABEL: Record<Vendor, string> = {
  anthropic: "Anthropic (Claude)",
  gemini: "Google Gemini",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  groq: "Groq",
};

export function detectKey(raw: string): KeyKind | null {
  const k = raw.trim();
  if (k.toLowerCase().replace(/\s+/g, " ") === LOCAL_CLAUDE) return { engine: "local" };
  if (/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) return { engine: "api", vendor: "anthropic" };
  // Gemini: classic Google API keys (AIza…) and the newer AQ.… format.
  if (/^AIza[0-9A-Za-z_-]{30,}$/.test(k) || /^AQ\.[0-9A-Za-z_.-]{20,}$/.test(k)) return { engine: "api", vendor: "gemini" };
  if (/^gsk_[A-Za-z0-9]{20,}$/.test(k)) return { engine: "api", vendor: "groq" };
  if (/^sk-or-[A-Za-z0-9_-]{20,}$/.test(k)) return { engine: "api", vendor: "openrouter" };
  if (/^sk-[A-Za-z0-9_-]{20,}$/.test(k)) return { engine: "api", vendor: "openai" };
  return null;
}
