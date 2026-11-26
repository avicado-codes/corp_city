import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ProviderName } from "@corp/shared";

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, "../../..");

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

const port = num(process.env.PORT, 8787);
const host = process.env.HOST ?? "127.0.0.1";
const loopback = host === "127.0.0.1" || host === "localhost" || host === "::1";

export const config = {
  port,
  host,
  /** Agent-made files (sites, docs, uploads) are served from this second port: a different origin,
   *  so an agent's HTML can never read the app's storage (e.g. a remembered key). */
  filesPort: num(process.env.FILES_PORT, port + 1),
  /** Allow the "claude -p" key: headless Claude Code on this machine's own login. On by default only
   *  when the server listens on loopback, since it bills the machine owner. */
  allowLocalClaude: process.env.LOCAL_CLAUDE ? process.env.LOCAL_CLAUDE === "1" : loopback,
  runsDir: path.resolve(REPO_ROOT, process.env.RUNS_DIR ?? "runs"),
  provider: (process.env.AGENT_PROVIDER ?? "mock") as Exclude<ProviderName, "replay">,
  maxConcurrent: num(process.env.MAX_CONCURRENT, 3),
  reviewMode: (process.env.REVIEW_MODE ?? "mixed") as "agent" | "auto" | "mixed",
  runBudgetUsd: num(process.env.RUN_BUDGET_USD, 4),
  turnTimeoutMs: num(process.env.TURN_TIMEOUT_MS, 200_000),
  // Demo agents run at a watchable pace (~1 min per session); raise for tests.
  mockSpeed: num(process.env.MOCK_SPEED, 0.4),
  replaySpeed: num(process.env.REPLAY_SPEED, 1),
  claudeBin: process.env.CLAUDE_BIN ?? "claude",
  ffmpegBin: process.env.FFMPEG_BIN ?? "ffmpeg",
  fontFile: process.env.VIDEO_FONT ?? "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  /** lite = cheapest live runs (fast model everywhere, auto reviews); demo = strong model for the
   *  Chief of Staff and the website. */
  liveProfile: (process.env.LIVE_PROFILE ?? "lite") as "lite" | "demo",
  /** How often a working agent posts a "what I did in the last minute" update. */
  updateIntervalMs: num(process.env.UPDATE_INTERVAL_MS, 60_000),
  /** Same for scripted demo agents, before MOCK_SPEED scaling (they finish a run in under a minute). */
  mockUpdateIntervalMs: num(process.env.MOCK_UPDATE_INTERVAL_MS, 2_000),
  maxUploads: 6,
  maxTickets: 12,
  maxAgents: 9,
  maxQuestionRounds: 2,
  version: "0.1.0",
};

/**
 * Profile-adjusted limits per engine. `strongRoles` get the strong model (null = use the role
 * catalog's model, for demo agents). Direct API turns are much cheaper than headless Claude Code
 * turns (no harness prompt, shared cached prefix), so api sessions can hire more.
 */
export function liveLimits(provider: string) {
  const strong = ["orchestrator", "web_developer"];
  if (provider === "claude-code") {
    if (config.liveProfile === "lite") return { maxHires: 4, maxConcurrent: Math.min(2, config.maxConcurrent), reviewMode: "auto" as const, strongRoles: [] as string[] };
    return { maxHires: 5, maxConcurrent: config.maxConcurrent, reviewMode: config.reviewMode, strongRoles: strong };
  }
  if (provider === "api") {
    if (config.liveProfile === "lite") return { maxHires: 6, maxConcurrent: config.maxConcurrent, reviewMode: "auto" as const, strongRoles: [] as string[] };
    return { maxHires: 8, maxConcurrent: config.maxConcurrent, reviewMode: "auto" as const, strongRoles: strong };
  }
  return { maxHires: config.maxAgents - 1, maxConcurrent: config.maxConcurrent, reviewMode: config.reviewMode, strongRoles: null as null | string[] };
}

export const publicBaseUrl = () => `http://${config.host}:${config.port}`;
