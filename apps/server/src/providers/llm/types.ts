// One small interface over every model API Corp City can call directly. Each adapter keeps the
// conversation in its own wire format, so nothing vendor-specific (e.g. thinking signatures) is lost.
import type { z } from "zod";
import type { Vendor } from "@corp/shared";

export interface ToolDef {
  name: string;
  description: string;
  shape: z.ZodRawShape;
}

export interface Call {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface Usage {
  /** Uncached input tokens. */
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** When the API reports the cost itself (OpenRouter). */
  costUsd?: number;
}

export interface Step {
  text: string;
  calls: Call[];
  usage: Usage;
  stop: "tools" | "end" | "length" | "refusal";
  model: string;
}

export interface ChatOptions {
  model: string;
  /** `shared` is identical across agents and goes first so the provider can cache it. */
  system: { shared: string; own: string };
  prompt: string;
  tools: ToolDef[];
  maxTokens: number;
  effort: "low" | "medium";
  signal: AbortSignal;
  /** Ask for a JSON reply (reviews). */
  json?: boolean;
}

export interface Chat {
  next(): Promise<Step>;
  reply(results: { call: Call; text: string; ok: boolean }[]): void;
}

export interface LlmClient {
  vendor: Vendor;
  chat(o: ChatOptions): Chat;
}

/** A failure worth showing the CEO (never contains the key). */
export class LlmError extends Error {}

export const emptyUsage = (): Usage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
