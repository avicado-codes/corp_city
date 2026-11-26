// Runs one agent turn as a headless Claude Code process (`claude -p --output-format stream-json`).
// Message shapes verified against Claude Code 2.1.332 (docs/05-agent-runtime.md §4).
import { spawn } from "node:child_process";
import readline from "node:readline";
import { config } from "../config.ts";
import { toolsFor } from "../runtime/tools.ts";
import type { AgentEvent, AgentProvider, TurnInput } from "./types.ts";

export function buildArgs(input: TurnInput): string[] {
  const { role, agent } = input;
  const companyTools = toolsFor(agent).map((t) => `mcp__company__${t.name}`);
  const effort = config.liveProfile === "lite" ? "low" : role.effort;
  const args = [
    "-p", input.prompt,
    "--output-format", "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--model", role.model,
    "--effort", effort,
    "--append-system-prompt", input.systemPrompt,
    "--tools", role.builtinTools.join(","),
    "--allowedTools", [...role.allowedTools, ...companyTools].join(","),
    "--permission-mode", "dontAsk",
    "--mcp-config", input.mcpConfigPath,
    "--strict-mcp-config",
    "--setting-sources", "project",
    "--disable-slash-commands",
    "--max-budget-usd", input.turnBudgetUsd.toFixed(2),
  ];
  if (input.resumeSessionId) args.push("--resume", input.resumeSessionId);
  for (const d of input.addDirs) args.push("--add-dir", d);
  return args;
}

export function cleanEnv(apiKey?: string): NodeJS.ProcessEnv {
  const env = { ...process.env };
  // If the server itself runs inside a Claude Code session, don't let child agents think they're nested.
  for (const k of Object.keys(env)) if (k === "CLAUDECODE" || k.startsWith("CLAUDE_CODE_")) delete env[k];
  // The CEO's key (from the new-session page) bills this turn to their Anthropic account.
  if (apiKey) env.ANTHROPIC_API_KEY = apiKey;
  return env;
}

/** Never let the CEO's key leak into an error that gets logged as an event. */
function scrub(text: string, key?: string) {
  return key ? text.split(key).join("[api key]") : text;
}

export const claudeCodeProvider: AgentProvider = {
  name: "claude-code",
  async *startTurn(input: TurnInput, signal: AbortSignal): AsyncIterable<AgentEvent> {
    const started = Date.now();
    const child = spawn(config.claudeBin, buildArgs(input), {
      cwd: input.cwd,
      env: cleanEnv(input.run.apiKey),
      stdio: ["ignore", "pipe", "pipe"],
    });
    const onAbort = () => child.kill("SIGTERM");
    signal.addEventListener("abort", onAbort, { once: true });

    let stderr = "";
    child.stderr.on("data", (d) => {
      stderr = (stderr + d).slice(-4000);
    });
    const exited = new Promise<number | null>((resolve) => {
      child.on("close", (code) => resolve(code));
      child.on("error", (err) => {
        stderr += String(err);
        resolve(-1);
      });
    });

    const seenTools = new Set<string>();
    let sawDeltas = false;
    let sessionId: string | null = input.resumeSessionId;
    let gotResult = false;

    const rl = readline.createInterface({ input: child.stdout });
    try {
      for await (const line of rl) {
        if (!line.trim()) continue;
        let msg: any;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        switch (msg.type) {
          case "system":
            if (msg.subtype === "init") {
              sessionId = msg.session_id ?? sessionId;
              yield { kind: "session", sessionId: msg.session_id, model: msg.model };
            }
            break;
          case "stream_event": {
            const ev = msg.event;
            if (ev?.type === "content_block_delta" && ev.delta?.type === "text_delta" && ev.delta.text) {
              sawDeltas = true;
              yield { kind: "thought", text: ev.delta.text };
            }
            break;
          }
          case "assistant": {
            for (const block of msg.message?.content ?? []) {
              if (block.type === "tool_use" && !seenTools.has(block.id)) {
                seenTools.add(block.id);
                yield { kind: "tool_started", toolUseId: block.id, tool: block.name, input: block.input };
              } else if (block.type === "text" && !sawDeltas && block.text) {
                yield { kind: "thought", text: block.text };
              }
            }
            break;
          }
          case "user": {
            const content = msg.message?.content;
            if (Array.isArray(content)) {
              for (const block of content) {
                if (block.type === "tool_result") {
                  yield { kind: "tool_completed", toolUseId: block.tool_use_id, ok: !block.is_error };
                }
              }
            }
            break;
          }
          case "rate_limit_event": {
            const r = msg.rate_limit_info ?? {};
            yield { kind: "rate_limit", window: r.rateLimitType ?? "unknown", status: r.status ?? "unknown", resetsAt: r.resetsAt ?? 0 };
            break;
          }
          case "result": {
            gotResult = true;
            const ok = msg.subtype === "success" && !msg.is_error;
            yield {
              kind: "turn_completed",
              ok,
              result: typeof msg.result === "string" ? msg.result : "",
              costUsd: Number(msg.total_cost_usd ?? 0),
              durationMs: Number(msg.duration_ms ?? Date.now() - started),
              numTurns: Number(msg.num_turns ?? 0),
              sessionId: msg.session_id ?? sessionId,
              error: ok ? undefined : `${msg.subtype ?? "error"}${msg.api_error_status ? ` (${msg.api_error_status})` : ""}`,
            };
            break;
          }
        }
      }
      const code = await exited;
      if (!gotResult && !signal.aborted) {
        yield {
          kind: "turn_completed",
          ok: false,
          result: "",
          costUsd: 0,
          durationMs: Date.now() - started,
          numTurns: 0,
          sessionId,
          error: `claude exited with code ${code}: ${scrub(stderr.trim().split("\n").slice(-3).join(" ").slice(0, 300), input.run.apiKey) || "no output"}`,
        };
      }
    } finally {
      signal.removeEventListener("abort", onAbort);
      if (child.exitCode === null) child.kill("SIGTERM");
    }
  },
};
