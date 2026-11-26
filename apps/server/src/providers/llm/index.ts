// The key decides the engine: "claude -p" runs headless Claude Code on this machine; a real key
// is checked against its own vendor and the session calls that vendor's API directly.
import { spawnSync } from "node:child_process";
import { VENDOR_LABEL, detectKey, type LlmInfo, type Vendor } from "@corp/shared";
import { config } from "../../config.ts";
import { anthropicClient, checkAnthropicKey } from "./anthropic.ts";
import { checkGeminiKey, geminiClient } from "./gemini.ts";
import { checkGroqKey, checkOpenAiKey, checkOpenRouterKey, openaiClient } from "./openai.ts";
import { LlmError, type LlmClient } from "./types.ts";

export { LlmError };
export type { LlmClient };

export function makeClient(vendor: Vendor, apiKey: string): LlmClient {
  switch (vendor) {
    case "anthropic":
      return anthropicClient(apiKey);
    case "gemini":
      return geminiClient(apiKey);
    case "openai":
    case "openrouter":
    case "groq":
      return openaiClient(vendor, apiKey);
  }
}

export type KeyCheck =
  | { ok: true; engine: "local"; label: string }
  | { ok: true; engine: "api"; label: string; llm: LlmInfo }
  | { ok: false; error: string };

let claudeProbe: { at: number; ok: boolean } | null = null;
function claudeInstalled() {
  if (claudeProbe && Date.now() - claudeProbe.at < 30_000) return claudeProbe.ok;
  const r = spawnSync(config.claudeBin, ["--version"], { encoding: "utf8", timeout: 5000 });
  claudeProbe = { at: Date.now(), ok: r.status === 0 };
  return claudeProbe.ok;
}

export async function checkKey(raw: string): Promise<KeyCheck> {
  const key = raw.trim();
  const kind = detectKey(key);
  if (!kind) return { ok: false, error: "That doesn't look like an Anthropic, Gemini, OpenAI, OpenRouter or Groq key." };
  if (kind.engine === "local") {
    if (!config.allowLocalClaude) return { ok: false, error: "Headless Claude on the server is turned off here. Paste an API key instead." };
    if (!claudeInstalled()) return { ok: false, error: "Claude Code isn't installed on the server, so claude -p can't run." };
    return { ok: true, engine: "local", label: "Headless Claude on this computer" };
  }
  const vendor = kind.vendor;
  try {
    let models: { fast: string; strong: string };
    switch (vendor) {
      case "anthropic":
        await checkAnthropicKey(key);
        models = { fast: process.env.ANTHROPIC_FAST_MODEL ?? "claude-haiku-5-5", strong: process.env.ANTHROPIC_STRONG_MODEL ?? "claude-sonnet-5-5" };
        break;
      case "gemini":
        models = await checkGeminiKey(key);
        break;
      case "openai":
        models = await checkOpenAiKey(key);
        break;
      case "openrouter":
        models = await checkOpenRouterKey(key);
        break;
      case "groq":
        models = await checkGroqKey(key);
        break;
    }
    return { ok: true, engine: "api", label: VENDOR_LABEL[vendor], llm: { vendor, ...models } };
  } catch (err) {
    const msg = err instanceof LlmError ? err.message : "Couldn't check the key. Try again in a moment.";
    return { ok: false, error: msg.split(key).join("[api key]") };
  }
}
