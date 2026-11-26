// Anthropic Messages API through the official SDK.
// Caching: one breakpoint after the shared system text (covers tools + shared text, identical for
// every agent in the session) and automatic caching of the growing conversation within a turn.
import Anthropic from "@anthropic-ai/sdk";
import { objectSchema } from "./schema.ts";
import { LlmError, type Chat, type ChatOptions, type LlmClient, type Step } from "./types.ts";

export function anthropicClient(apiKey: string): LlmClient {
  const client = new Anthropic({ apiKey, maxRetries: 2 });
  return {
    vendor: "anthropic",
    chat(o: ChatOptions): Chat {
      const tools: Anthropic.Tool[] = o.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: objectSchema(t.shape) as Anthropic.Tool.InputSchema,
      }));
      const system: Anthropic.TextBlockParam[] = [
        { type: "text", text: o.system.shared, cache_control: { type: "ephemeral" } },
        ...(o.system.own ? [{ type: "text" as const, text: o.system.own }] : []),
      ];
      const prompt = o.json ? `${o.prompt}\n\nReply with the JSON object only.` : o.prompt;
      const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
      return {
        async next(): Promise<Step> {
          let r: Anthropic.Message;
          try {
            r = await client.messages.create(
              {
                model: o.model,
                max_tokens: o.maxTokens,
                system,
                messages,
                ...(tools.length ? { tools } : {}),
                cache_control: { type: "ephemeral" },
                output_config: { effort: o.effort },
              },
              { signal: o.signal },
            );
          } catch (err) {
            throw toLlmError(err);
          }
          // Keep the whole assistant turn (thinking blocks included) for the next request.
          messages.push({ role: "assistant", content: r.content });
          const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
          const calls = r.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, args: (b.input ?? {}) as Record<string, unknown> }] : []));
          const u = r.usage;
          return {
            text,
            calls,
            model: r.model,
            usage: { input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 },
            stop: r.stop_reason === "tool_use" ? "tools" : r.stop_reason === "max_tokens" ? "length" : r.stop_reason === "refusal" ? "refusal" : "end",
          };
        },
        reply(results) {
          messages.push({
            role: "user",
            content: results.map((x) => ({ type: "tool_result" as const, tool_use_id: x.call.id, content: x.text, is_error: !x.ok })),
          });
        },
      };
    },
  };
}

function toLlmError(err: unknown): Error {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return new LlmError("Anthropic rejected the API key.");
  if (err instanceof Anthropic.RateLimitError) return new LlmError("Anthropic rate limit reached. Try again in a minute.");
  if (err instanceof Anthropic.NotFoundError) return new LlmError("That Claude model isn't available to this key.");
  if (err instanceof Anthropic.BadRequestError) return new LlmError(`Anthropic refused the request: ${err.message.slice(0, 200)}`);
  if (err instanceof Anthropic.APIError) return new LlmError(`Anthropic error ${err.status ?? ""}: ${err.message.slice(0, 160)}`);
  return err as Error;
}

/** Cheap key check: list one model. */
export async function checkAnthropicKey(apiKey: string): Promise<void> {
  try {
    await new Anthropic({ apiKey, maxRetries: 0, timeout: 8000 }).models.list({ limit: 1 });
  } catch (err) {
    throw toLlmError(err);
  }
}
