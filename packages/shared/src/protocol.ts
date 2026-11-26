// WebSocket commands (client → server) and server → client frames.
import { z } from "zod";
import type { AnyEvent } from "./events.ts";

export const CommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("subscribe"), runId: z.string(), sinceSeq: z.number().int().optional() }),
  z.object({ type: z.literal("unsubscribe"), runId: z.string() }),
  z.object({
    type: z.literal("chat.send"),
    runId: z.string(),
    to: z.string(), // "orchestrator" or agentId
    text: z.string().min(1).max(4000),
  }),
  z.object({ type: z.literal("agent.request_status"), runId: z.string(), agentId: z.string() }),
  z.object({ type: z.literal("agent.interrupt"), runId: z.string(), agentId: z.string() }),
  z.object({
    type: z.literal("org.approve"),
    runId: z.string(),
    removeRoles: z.array(z.string()).optional(),
    addRoles: z.array(z.string()).optional(),
  }),
  z.object({ type: z.literal("org.skip_questions"), runId: z.string() }),
  z.object({
    type: z.literal("artifact.review"),
    runId: z.string(),
    artifactId: z.string(),
    verdict: z.enum(["approved", "changes_requested"]),
    notes: z.string().max(2000).optional(),
  }),
  z.object({
    type: z.literal("update.respond"),
    runId: z.string(),
    updateId: z.string(),
    verdict: z.enum(["liked", "redo"]),
    text: z.string().max(2000).optional(),
  }),
  z.object({ type: z.literal("memory.add"), runId: z.string(), text: z.string().min(2).max(1200) }),
  z.object({ type: z.literal("run.pause"), runId: z.string() }),
  z.object({ type: z.literal("run.resume"), runId: z.string() }),
]);

export type Command = z.infer<typeof CommandSchema>;

export type ServerFrame =
  | { type: "hello"; version: string; provider: string }
  | { type: "ack"; ok: boolean; error?: string; command: string }
  | { type: "event"; event: AnyEvent }
  | { type: "caught_up"; runId: string; lastSeq: number };

export const CreateRunSchema = z.object({
  pitch: z.string().max(6000).optional(),
  title: z.string().max(80).optional(),
  deliverables: z.array(z.string().max(40)).max(12).optional(),
  /** A model API key (Anthropic, Gemini, OpenAI, OpenRouter, Groq) or the literal "claude -p" for headless
   *  Claude on the server machine. Kept in server memory only; never written to the session log. */
  apiKey: z.string().max(300).optional(),
  /** Dev/testing override; normally the key decides. */
  provider: z.enum(["claude-code", "api", "mock"]).optional(),
});
