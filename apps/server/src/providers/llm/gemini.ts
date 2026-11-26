// Google Gemini (generateContent REST API). Gemini caches repeated prefixes implicitly, so the
// shared system text goes first and the tool list is the same for every agent.
import { geminiSchema, objectSchema } from "./schema.ts";
import { getJson, postJson } from "./http.ts";
import type { Chat, ChatOptions, LlmClient, Step } from "./types.ts";

const BASE = process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta";
const WHO = "Gemini";

/** Thinking costs output tokens; keep it small. Only set for models known to accept the field. */
function thinking(model: string, effort: "low" | "medium") {
  if (/^gemini-2\.5-flash/.test(model)) return { thinkingBudget: effort === "low" ? 0 : 1024 };
  if (/^gemini-2\.5-pro/.test(model)) return { thinkingBudget: effort === "low" ? 128 : 1024 };
  if (/^gemini-3/.test(model)) return { thinkingLevel: "low" };
  return undefined;
}

export function geminiClient(apiKey: string): LlmClient {
  return {
    vendor: "gemini",
    chat(o: ChatOptions): Chat {
      const decls = o.tools.map((t) => {
        const parameters = geminiSchema(objectSchema(t.shape));
        return parameters ? { name: t.name, description: t.description, parameters } : { name: t.name, description: t.description };
      });
      const contents: any[] = [{ role: "user", parts: [{ text: o.prompt }] }];
      const think = thinking(o.model, o.effort);
      const body = () => ({
        systemInstruction: { parts: [{ text: o.system.own ? `${o.system.shared}\n\n${o.system.own}` : o.system.shared }] },
        contents,
        ...(decls.length ? { tools: [{ functionDeclarations: decls }], toolConfig: { functionCallingConfig: { mode: "AUTO" } } } : {}),
        generationConfig: {
          maxOutputTokens: o.maxTokens,
          ...(think ? { thinkingConfig: think } : {}),
          ...(o.json ? { responseMimeType: "application/json" } : {}),
        },
      });
      let n = 0;
      return {
        async next(): Promise<Step> {
          const r = await postJson(`${BASE}/models/${encodeURIComponent(o.model)}:generateContent`, { "x-goog-api-key": apiKey }, body(), o.signal, WHO);
          const cand = r.candidates?.[0];
          const u = r.usageMetadata ?? {};
          const cached = u.cachedContentTokenCount ?? 0;
          const usage = { input: Math.max(0, (u.promptTokenCount ?? 0) - cached), output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), cacheRead: cached, cacheWrite: 0 };
          if (!cand?.content?.parts) {
            const blocked = r.promptFeedback?.blockReason || cand?.finishReason === "SAFETY";
            return { text: "", calls: [], usage, model: o.model, stop: blocked ? "refusal" : cand?.finishReason === "MAX_TOKENS" ? "length" : "end" };
          }
          // Keep the model turn as-is: newer models attach thought signatures that must come back.
          contents.push(cand.content);
          const parts: any[] = cand.content.parts;
          const text = parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
          const calls = parts
            .filter((p) => p.functionCall)
            .map((p) => ({ id: p.functionCall.id ?? `g${++n}`, name: p.functionCall.name, args: p.functionCall.args ?? {}, native: !!p.functionCall.id }));
          return {
            text,
            calls,
            usage,
            model: r.modelVersion ?? o.model,
            stop: calls.length ? "tools" : cand.finishReason === "MAX_TOKENS" ? "length" : cand.finishReason === "SAFETY" ? "refusal" : "end",
          };
        },
        reply(results) {
          contents.push({
            role: "user",
            parts: results.map((x) => ({
              functionResponse: {
                ...((x.call as any).native ? { id: x.call.id } : {}),
                name: x.call.name,
                response: x.ok ? { result: x.text } : { error: x.text },
              },
            })),
          });
        },
      };
    },
  };
}

/** Check the key by listing models, and pick a cheap and a strong one this key can use. */
export async function checkGeminiKey(apiKey: string): Promise<{ fast: string; strong: string }> {
  const r = await getJson(`${BASE}/models?pageSize=200`, { "x-goog-api-key": apiKey }, WHO);
  const names: string[] = (r.models ?? [])
    .filter((m: any) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
    .map((m: any) => String(m.name).replace(/^models\//, ""));
  const best = (re: RegExp) =>
    names
      .map((n) => ({ n, m: re.exec(n) }))
      .filter((x) => x.m)
      .sort((a, b) => parseFloat(b.m![1]) - parseFloat(a.m![1]))[0]?.n;
  const fast = process.env.GEMINI_FAST_MODEL ?? best(/^gemini-(\d+(?:\.\d+)?)-flash$/) ?? best(/^gemini-(\d+(?:\.\d+)?)-flash(?:-preview[\w-]*)?$/) ?? "gemini-2.5-flash";
  const strong = process.env.GEMINI_STRONG_MODEL ?? best(/^gemini-(\d+(?:\.\d+)?)-pro$/) ?? fast;
  return { fast, strong };
}
