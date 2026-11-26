// Agents as direct model API calls (Anthropic, Gemini, OpenAI, OpenRouter, Groq) on the CEO's key.
// No harness: each turn is a short tool loop over the company tools, with the ticket, inputs and
// memory already in the prompt. See docs/05-agent-runtime.md.
import { ORCHESTRATOR_ID, type CompanyToolName } from "@corp/shared";
import { apiTools } from "../runtime/tools.ts";
import { makeClient, LlmError } from "./llm/index.ts";
import { costOf } from "./llm/pricing.ts";
import { emptyUsage, type Call } from "./llm/types.ts";
import type { AgentEvent, AgentProvider, TurnInput } from "./types.ts";

/** Most turns need 2-4 calls (submit, maybe remember); planning and the pitch need more. */
function maxSteps(input: TurnInput) {
  if (input.job.kind === "plan") return 14;
  if (input.job.kind === "pitch") return 10;
  if (input.job.kind === "message" && input.agent.id === ORCHESTRATOR_ID) return 6;
  return 6;
}

function maxTokens(input: TurnInput) {
  if (input.job.kind === "ticket" && input.role.id === "web_developer") return 14_000;
  if (input.job.kind === "plan" || input.job.kind === "ticket") return 6_000;
  return 2_000;
}

export const apiProvider: AgentProvider = {
  name: "api",
  async *startTurn(input: TurnInput, signal: AbortSignal): AsyncIterable<AgentEvent> {
    const h = input.run;
    const llm = h.state.run?.llm;
    const started = Date.now();
    const done = (ok: boolean, result: string, costUsd: number, steps: number, error?: string, model?: string): AgentEvent => ({
      kind: "turn_completed",
      ok,
      result,
      costUsd,
      durationMs: Date.now() - started,
      numTurns: steps,
      sessionId: null,
      error,
      model,
    });
    if (!llm || !h.apiKey) {
      yield done(false, "", 0, 0, "No API key for this session. Add it again from the session page.");
      return;
    }
    const strong = input.role.model === "sonnet" || input.role.model === "opus";
    const model = strong ? llm.strong : llm.fast;
    const chat = makeClient(llm.vendor, h.apiKey).chat({
      model,
      system: input.systemParts,
      prompt: input.prompt,
      tools: apiTools(),
      maxTokens: maxTokens(input),
      effort: strong ? "medium" : "low",
      signal,
    });

    let cost = 0;
    let text = "";
    let served = model;
    let steps = 0;
    const total = emptyUsage();
    try {
      while (steps < maxSteps(input)) {
        steps++;
        const step = await chat.next();
        served = step.model || served;
        const c = costOf(llm.vendor, served, step.usage);
        cost += c;
        for (const k of ["input", "output", "cacheRead", "cacheWrite"] as const) total[k] += step.usage[k];
        if (step.text.trim()) text = step.text.trim();
        if (step.stop === "refusal") {
          yield done(false, text, cost, steps, "The model declined this request.", served);
          return;
        }
        if (!step.calls.length) break;
        const results: { call: Call; text: string; ok: boolean }[] = [];
        for (const call of step.calls) {
          yield { kind: "tool_started", toolUseId: call.id, tool: call.name, input: call.args };
          const r =
            "__invalid" in call.args
              ? { ok: false, text: "Your tool arguments weren't valid JSON. Try again." }
              : await input.callTool(call.name as CompanyToolName, call.args);
          yield { kind: "tool_completed", toolUseId: call.id, ok: r.ok };
          results.push({ call, text: r.text, ok: r.ok });
        }
        chat.reply(results);
        if (cost >= input.turnBudgetUsd) {
          yield done(true, text || "I ran out of budget for this step.", cost, steps, undefined, served);
          return;
        }
      }
      if (process.env.LOG_USAGE) console.log(`[usage] ${input.agent.name} ${input.job.kind} ${served} in=${total.input} cached=${total.cacheRead} write=${total.cacheWrite} out=${total.output} $${cost.toFixed(4)}`);
      yield done(true, text, cost, steps, undefined, served);
    } catch (err) {
      if (signal.aborted) throw err;
      const msg = err instanceof LlmError ? err.message : `Model call failed: ${(err as Error).message}`;
      yield done(false, text, cost, steps, msg.split(h.apiKey).join("[api key]"), served);
    }
  },
};
