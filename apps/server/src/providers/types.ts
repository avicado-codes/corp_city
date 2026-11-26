import type { Agent, CompanyToolName, RoleTemplate } from "@corp/shared";
import type { Job, RunHandle } from "../runHandle.ts";

export interface ToolResult {
  ok: boolean;
  text: string;
}

export interface TurnInput {
  run: RunHandle;
  agent: Agent;
  role: RoleTemplate;
  job: Job;
  prompt: string;
  systemPrompt: string;
  /** The same system prompt split for caching: `shared` is identical for every agent of the run. */
  systemParts: { shared: string; own: string };
  cwd: string;
  addDirs: string[];
  mcpConfigPath: string;
  resumeSessionId: string | null;
  turnBudgetUsd: number;
  /** Direct access to company tools (used by the mock provider; claude-code goes through MCP). */
  callTool: (name: CompanyToolName, args: Record<string, unknown>) => Promise<ToolResult>;
}

export type AgentEvent =
  | { kind: "session"; sessionId: string; model: string }
  | { kind: "thought"; text: string }
  | { kind: "tool_started"; toolUseId: string; tool: string; input: unknown }
  | { kind: "tool_completed"; toolUseId: string; ok: boolean }
  | { kind: "rate_limit"; window: string; status: string; resetsAt: number }
  | {
      kind: "turn_completed";
      ok: boolean;
      result: string;
      costUsd: number;
      durationMs: number;
      numTurns: number;
      sessionId: string | null;
      error?: string;
      /** The exact model that ran, when the provider knows it. */
      model?: string;
    };

export interface AgentProvider {
  readonly name: string;
  startTurn(input: TurnInput, signal: AbortSignal): AsyncIterable<AgentEvent>;
}
