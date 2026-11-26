// The automatic quality check on live runs. Free checks first (files exist, aren't empty or
// trivially short); then, on a ticket's first version only, one small structured call to the cheap
// model that judges the work against the acceptance criteria. No tools, no agent loop.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { ORCHESTRATOR_ID, currentArtifacts } from "@corp/shared";
import { config } from "../config.ts";
import { newId, nowIso } from "../ids.ts";
import type { RunHandle } from "../runHandle.ts";
import { cleanEnv } from "../providers/claudeCode.ts";
import { makeClient } from "../providers/llm/index.ts";
import { costOf } from "../providers/llm/pricing.ts";

const REVIEWER =
  "You are a fast, fair quality checker for a small company's deliverables. Approve work that meets the acceptance criteria, even if it could be better. Request changes only when a criterion is clearly missed or the work is unusable, and say exactly what to fix in one or two sentences.";

/** Problems a file check can find without a model. */
export function quickProblems(h: RunHandle, ticketId: string): string | null {
  const arts = currentArtifacts(h.state, ticketId);
  if (arts.length === 0) return "No artifacts were submitted.";
  for (const a of arts) {
    let text = "";
    try {
      const abs = h.resolveInWorkspace(a.path);
      const st = fs.statSync(abs);
      if (st.size === 0) return `${a.title} is empty.`;
      if (a.kind === "markdown" || a.kind === "csv" || a.kind === "site") text = fs.readFileSync(abs, "utf8");
    } catch {
      return `${a.title} is missing on disk.`;
    }
    if (a.kind === "markdown" && text.trim().length < 120) return `${a.title} is too short to be useful. Write the full deliverable.`;
    if (a.kind === "csv" && text.trim().split("\n").length < 2) return `${a.title} has no data rows.`;
    if (a.kind === "site" && !/<body[\s>]/i.test(text)) return `${a.title} isn't a complete HTML page (no <body>).`;
  }
  return null;
}

function reviewPrompt(h: RunHandle, ticketId: string) {
  const t = h.state.tickets[ticketId];
  const body = currentArtifacts(h.state, ticketId)
    .map((a) => {
      let text = "";
      try {
        text = a.kind === "video" || a.kind === "image" ? "(binary file)" : fs.readFileSync(h.resolveInWorkspace(a.path), "utf8").slice(0, a.kind === "site" ? 5000 : 3500);
      } catch {
        text = "(missing)";
      }
      return `### ${a.title} (${a.kind})\n${text}`;
    })
    .join("\n\n");
  return [
    `Ticket: ${t.title}`,
    t.description,
    `Acceptance criteria:\n${t.acceptanceCriteria.map((c) => `- ${c}`).join("\n")}`,
    `Submitted work:\n${body}`,
    'Answer with JSON only: {"verdict": "approved" | "changes_requested", "notes": "one or two sentences"}',
  ].join("\n\n");
}

function parseVerdict(text: string): { verdict: "approved" | "changes_requested"; notes: string } | null {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return null;
  try {
    const v = JSON.parse(m[0]);
    if (v.verdict !== "approved" && v.verdict !== "changes_requested") return null;
    return { verdict: v.verdict, notes: String(v.notes ?? "").slice(0, 600) };
  } catch {
    return null;
  }
}

interface Judged {
  verdict: "approved" | "changes_requested";
  notes: string;
  costUsd: number;
  model: string;
}

async function judgeWithApi(h: RunHandle, prompt: string, signal: AbortSignal): Promise<Judged | null> {
  const llm = h.state.run?.llm;
  if (!llm || !h.apiKey) return null;
  const step = await makeClient(llm.vendor, h.apiKey)
    .chat({ model: llm.fast, system: { shared: REVIEWER, own: "" }, prompt, tools: [], maxTokens: 800, effort: "low", signal, json: true })
    .next();
  const v = parseVerdict(step.text);
  return v && { ...v, costUsd: costOf(llm.vendor, step.model, step.usage), model: step.model };
}

/** Headless Claude with no tools: smallest possible Claude Code turn. */
function judgeWithClaude(h: RunHandle, prompt: string, signal: AbortSignal): Promise<Judged | null> {
  return new Promise((resolve) => {
    const args = ["-p", prompt, "--output-format", "json", "--model", "haiku", "--effort", "low", "--tools", "", "--append-system-prompt", REVIEWER, "--permission-mode", "dontAsk", "--setting-sources", "project", "--disable-slash-commands", "--max-budget-usd", "0.05"];
    const child = spawn(config.claudeBin, args, { cwd: h.dir, env: cleanEnv(h.apiKey), stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    signal.addEventListener("abort", () => child.kill("SIGTERM"), { once: true });
    child.on("close", () => {
      try {
        const r = JSON.parse(out);
        const v = parseVerdict(String(r.result ?? ""));
        resolve(v && { ...v, costUsd: Number(r.total_cost_usd ?? 0), model: "haiku" });
      } catch {
        resolve(null);
      }
    });
    child.on("error", () => resolve(null));
  });
}

/** Judge a ticket in the background; returns null when no model check applies or it failed. */
export async function modelReview(h: RunHandle, ticketId: string): Promise<Judged | null> {
  const provider = h.state.run?.provider;
  if (provider !== "api" && provider !== "claude-code") return null;
  const signal = AbortSignal.timeout(90_000);
  const started = Date.now();
  try {
    const prompt = reviewPrompt(h, ticketId);
    const j = provider === "api" ? await judgeWithApi(h, prompt, signal) : await judgeWithClaude(h, prompt, signal);
    if (j && j.costUsd > 0) {
      h.emit("ledger.entry", {
        entry: { id: newId("led"), agentId: ORCHESTRATOR_ID, department: "exec", ticketId, costUsd: j.costUsd, durationMs: Date.now() - started, model: j.model, ts: nowIso() },
      });
    }
    return j;
  } catch {
    return null;
  }
}
