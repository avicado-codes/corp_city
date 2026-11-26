// OpenAI Chat Completions, plus OpenRouter and Groq (same wire format). They cache long repeated
// prefixes automatically where the model supports it, so the shared system text goes first and
// tools never change.
import type { Vendor } from "@corp/shared";
import { objectSchema } from "./schema.ts";
import { getJson, postJson } from "./http.ts";
import type { Chat, ChatOptions, LlmClient, Step } from "./types.ts";

type Compat = "openai" | "openrouter" | "groq";
const BASES: Record<Compat, string> = {
  openai: process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
  openrouter: process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
  groq: process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1",
};
const WHO: Record<Compat, string> = { openai: "OpenAI", openrouter: "OpenRouter", groq: "Groq" };

const reasoning = (model: string) => /^(?:openai\/)?(gpt-5|gpt-oss|o\d)/.test(model);
// Groq returns 400 tool_use_failed when an open model writes a malformed tool call; a fresh
// sample usually gets it right.
const badToolCall = (e: unknown) => e instanceof Error && /tool_use_failed|failed to call a function/i.test(e.message);

export function openaiClient(vendor: Compat, apiKey: string): LlmClient {
  return {
    vendor: vendor as Vendor,
    chat(o: ChatOptions): Chat {
      const tools = o.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: objectSchema(t.shape) } }));
      const messages: any[] = [
        { role: "system", content: o.system.own ? `${o.system.shared}\n\n${o.system.own}` : o.system.shared },
        { role: "user", content: o.json ? `${o.prompt}\n\nReply in json.` : o.prompt },
      ];
      return {
        async next(): Promise<Step> {
          const body: Record<string, unknown> = {
            model: o.model,
            messages,
            ...(tools.length ? { tools, tool_choice: "auto" } : {}),
            ...(o.json ? { response_format: { type: "json_object" } } : {}),
          };
          if (vendor === "openrouter") body.max_tokens = o.maxTokens;
          else body.max_completion_tokens = o.maxTokens;
          if (reasoning(o.model)) body.reasoning_effort = "low";
          if (vendor === "openrouter") body.usage = { include: true };
          let r: any;
          for (let attempt = 0; ; attempt++) {
            try {
              r = await postJson(`${BASES[vendor]}/chat/completions`, { authorization: `Bearer ${apiKey}` }, body, o.signal, WHO[vendor]);
              break;
            } catch (e) {
              if (attempt < 2 && badToolCall(e)) continue;
              throw e;
            }
          }
          const choice = r.choices?.[0];
          const msg = choice?.message ?? { role: "assistant", content: "" };
          messages.push({ role: "assistant", content: msg.content ?? "", ...(msg.tool_calls?.length ? { tool_calls: msg.tool_calls } : {}) });
          const calls = (msg.tool_calls ?? []).map((c: any) => {
            let args: Record<string, unknown> = {};
            try {
              args = JSON.parse(c.function?.arguments || "{}");
            } catch {
              args = { __invalid: c.function?.arguments };
            }
            return { id: c.id, name: c.function?.name, args };
          });
          const u = r.usage ?? {};
          const cached = u.prompt_tokens_details?.cached_tokens ?? 0;
          return {
            text: typeof msg.content === "string" ? msg.content : "",
            calls,
            model: r.model ?? o.model,
            usage: { input: Math.max(0, (u.prompt_tokens ?? 0) - cached), output: u.completion_tokens ?? 0, cacheRead: cached, cacheWrite: 0, ...(typeof u.cost === "number" ? { costUsd: u.cost } : {}) },
            stop: calls.length ? "tools" : choice?.finish_reason === "length" ? "length" : choice?.finish_reason === "content_filter" ? "refusal" : "end",
          };
        },
        reply(results) {
          for (const x of results) messages.push({ role: "tool", tool_call_id: x.call.id, content: x.ok ? x.text : `Error: ${x.text}` });
        },
      };
    },
  };
}

function bestVersion(names: string[], re: RegExp) {
  return names
    .map((n) => ({ n, m: re.exec(n) }))
    .filter((x) => x.m)
    .sort((a, b) => parseFloat(b.m![1]) - parseFloat(a.m![1]))[0]?.n;
}

export async function checkOpenAiKey(apiKey: string): Promise<{ fast: string; strong: string }> {
  const r = await getJson(`${BASES.openai}/models`, { authorization: `Bearer ${apiKey}` }, WHO.openai);
  const names: string[] = (r.data ?? []).map((m: any) => String(m.id));
  const fast = process.env.OPENAI_FAST_MODEL ?? bestVersion(names, /^gpt-(\d+(?:\.\d+)?)-mini$/) ?? "gpt-4.1-mini";
  const strong = process.env.OPENAI_STRONG_MODEL ?? bestVersion(names, /^gpt-(\d+(?:\.\d+)?)$/) ?? fast;
  return { fast, strong };
}

/** Groq hosts open models. Prefer ones with dependable tool calling; GROQ_*_MODEL overrides. */
export async function checkGroqKey(apiKey: string): Promise<{ fast: string; strong: string }> {
  const r = await getJson(`${BASES.groq}/models`, { authorization: `Bearer ${apiKey}` }, WHO.groq);
  const names = new Set<string>((r.data ?? []).map((m: any) => String(m.id)));
  const first = (list: string[]) => list.find((n) => names.has(n));
  const fast = process.env.GROQ_FAST_MODEL ?? first(["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "openai/gpt-oss-20b"]) ?? "llama-3.3-70b-versatile";
  const strong = process.env.GROQ_STRONG_MODEL ?? first(["moonshotai/kimi-k2-instruct-0905", "moonshotai/kimi-k2-instruct", "openai/gpt-oss-120b"]) ?? fast;
  return { fast, strong };
}

export async function checkOpenRouterKey(apiKey: string): Promise<{ fast: string; strong: string }> {
  await getJson(`${BASES.openrouter}/key`, { authorization: `Bearer ${apiKey}` }, WHO.openrouter);
  const fast = process.env.OPENROUTER_FAST_MODEL ?? "google/gemini-2.5-flash";
  return { fast, strong: process.env.OPENROUTER_STRONG_MODEL ?? fast };
}
