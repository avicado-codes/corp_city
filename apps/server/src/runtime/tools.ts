// Company tools: the only way agents change the company. Exposed over MCP (claude-code)
// and called directly by the mock provider. See docs/05-agent-runtime.md §3.
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  DEPARTMENTS,
  ORCHESTRATOR_ID,
  ROLES_BY_ID,
  currentArtifacts,
  parseArtifactData,
  type Agent,
  type Artifact,
  type ArtifactKind,
  type CompanyToolName,
  type DepartmentId,
} from "@corp/shared";
import { newId, nowIso } from "../ids.ts";
import type { RunHandle } from "../runHandle.ts";
import type { ToolResult } from "../providers/types.ts";
import { remember, searchMemory } from "./memory.ts";
import { noteArtifact } from "./updates.ts";
import {
  RuleError,
  applyReview,
  createTicket,
  finalizeOrg,
  proposeRole,
  roleOf,
  say,
  setTicketStatus,
} from "./workflow.ts";

export interface ToolCtx {
  h: RunHandle;
  agent: Agent;
}

export interface ToolSpec {
  name: CompanyToolName;
  description: string;
  shape: z.ZodRawShape;
  /** Which agents get this tool. */
  for: "all" | "orchestrator" | "leads";
  run: (ctx: ToolCtx, args: any) => string | Promise<string>;
}

const KINDS = ["markdown", "csv", "json", "video", "site", "image"] as const;
const EXT: Record<ArtifactKind, string> = { markdown: "md", csv: "csv", json: "json", video: "mp4", site: "html", image: "png" };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "artifact";

const TEXT_PREVIEW = 3500;

function readText(h: RunHandle, rel: string, max = TEXT_PREVIEW): string {
  try {
    const t = fs.readFileSync(h.resolveInWorkspace(rel), "utf8");
    return t.length > max ? t.slice(0, max) + "\n…(truncated)" : t;
  } catch {
    return "(file missing)";
  }
}

function ticketForAgent(ctx: ToolCtx, ticketId?: string) {
  const id = ticketId ?? ctx.agent.currentTicketId;
  const t = id ? ctx.h.state.tickets[id] ?? Object.values(ctx.h.state.tickets).find((x) => x.key === id) : undefined;
  if (!t) throw new RuleError("No such ticket. Pass the ticketId from your prompt.");
  return t;
}

/** Describe a ticket plus the artifacts of its dependencies (text inlined). */
export function describeTicket(h: RunHandle, ticketId: string): string {
  const t = h.state.tickets[ticketId];
  const deps = t.dependsOn.map((d) => h.state.tickets[d]).filter(Boolean);
  // The Plan Editor rewrites its inputs into one document, so it needs (nearly) all of each draft.
  const assembling = h.state.agents[t.ownerId]?.roleId === "editor";
  const limit = (hasData: boolean) => (assembling ? 6000 : hasData ? 1200 : 2500);
  const inputs = deps.flatMap((d) =>
    currentArtifacts(h.state, d.id).map((a) => {
      const where = h.state.run?.provider === "api" ? a.path : h.resolveInWorkspace(a.path);
      // Structured data is the compact form; the file itself is a digest, not the whole thing.
      const data = a.data ? `\n  data: ${JSON.stringify(a.data)}` : "";
      const body = a.kind === "video" || a.kind === "image" || a.kind === "site" ? "" : `\n\`\`\`\n${readText(h, a.path, limit(!!a.data))}\n\`\`\``;
      return `- ${a.title} (${a.kind}) by ${h.state.agents[a.authorId]?.name ?? a.authorId}: ${a.summary}\n  path: ${where}${data}${body}`;
    }),
  );
  return [
    `Ticket ${t.key} (id ${t.id}): ${t.title}`,
    `Status: ${t.status}, revision ${t.revision}`,
    t.description,
    `Acceptance criteria:\n${t.acceptanceCriteria.map((c) => `- ${c}`).join("\n")}`,
    t.feedback && (t.status === "changes_requested" || t.revision > 0) ? `Feedback to address: ${t.feedback}` : "",
    inputs.length ? `Inputs from teammates:\n${inputs.join("\n")}` : "Inputs from teammates: none",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function companyStatus(h: RunHandle): string {
  const s = h.state;
  const agents = s.agentOrder.map((id) => s.agents[id]);
  const lines = agents.map((a) => `- ${a.id} ${a.name} (${a.title}, ${a.department}) status=${a.status} spent=$${a.spentUsd.toFixed(3)}`);
  const tickets = s.ticketOrder.map((id) => s.tickets[id]).map(
    (t) => `- ${t.key} ${t.id} [${t.status}] "${t.title}" owner=${s.agents[t.ownerId]?.name ?? t.ownerId} deps=${t.dependsOn.map((d) => s.tickets[d]?.key).join(",") || "-"}`,
  );
  return [
    `Company: ${s.run?.companyName || "(unnamed)"} · phase ${s.run?.phase} · spent $${s.ledger.totalUsd.toFixed(3)} of $${s.run?.budgetUsd}`,
    `Team:\n${lines.join("\n")}`,
    `Tickets:\n${tickets.join("\n") || "(none)"}`,
  ].join("\n\n");
}

const deptIds = Object.keys(DEPARTMENTS) as [DepartmentId, ...DepartmentId[]];

export const TOOLS: ToolSpec[] = [
  {
    name: "get_ticket",
    for: "all",
    description: "Read a ticket (defaults to your current ticket) including your teammates' input artifacts.",
    shape: { ticketId: z.string().optional() },
    run: (ctx, a) => describeTicket(ctx.h, ticketForAgent(ctx, a.ticketId).id),
  },
  {
    name: "read_wiki",
    for: "all",
    description: "Read a company wiki page: 'company' (charter) or 'team' (onboarding cards).",
    shape: { page: z.enum(["company", "team"]) },
    run: (ctx, a) => readText(ctx.h, `wiki/${a.page}.md`, 6000).replace("(file missing)", "(not written yet)"),
  },
  {
    name: "update_status",
    for: "all",
    description: "Show a short present-tense line about what you're doing right now (max 80 chars), e.g. 'Comparing Etsy prices'.",
    shape: { activity: z.string().min(1).max(120) },
    run: (ctx, a) => {
      ctx.h.emit("agent.status_changed", {
        agentId: ctx.agent.id,
        status: ctx.h.state.agents[ctx.agent.id].status,
        activity: String(a.activity).slice(0, 80),
      });
      return "Status updated.";
    },
  },
  {
    name: "submit_artifact",
    for: "all",
    description:
      "Submit a deliverable for your ticket. Text kinds (markdown/csv/json) and site: pass `content` and a `filename` like 'copy.md' or 'index.html'. Files you created in your working directory: pass `path`. Optional `data`: a JSON string with the deliverable's key numbers or items, in the shape your ticket asks for. Your ticket goes to review when your turn ends. You may submit several artifacts for one ticket.",
    shape: {
      ticketId: z.string(),
      kind: z.enum(KINDS),
      title: z.string().min(1).max(80),
      summary: z.string().min(1).max(300),
      filename: z.string().max(80).optional(),
      content: z.string().optional(),
      path: z.string().optional(),
      data: z.string().max(12000).optional(),
    },
    run: (ctx, a) => submitArtifact(ctx, a),
  },
  {
    name: "ask_manager",
    for: "all",
    description: "Ask your manager (or the CEO, if you report to them) one question. Don't wait: continue with your best judgment.",
    shape: { question: z.string().min(1).max(600) },
    run: (ctx, a) => {
      const mgr = ctx.agent.reportsTo ?? "ceo";
      const msg = say(ctx.h, ctx.agent.id, mgr, a.question, "question", ctx.agent.id);
      if (mgr !== "ceo" && ctx.h.state.agents[mgr]) ctx.h.enqueue({ kind: "message", agentId: mgr, messageId: msg.id });
      return "Question sent. Continue with your best judgment; any answer will reach you later.";
    },
  },
  {
    name: "create_ticket",
    for: "leads",
    description:
      "Create a ticket and assign it to a teammate (ownerId = their agent id). Use dependsOn with ids of tickets that must finish first. Returns the new ticket id.",
    shape: {
      title: z.string().min(1).max(100),
      description: z.string().min(1).max(1500),
      acceptanceCriteria: z.array(z.string().max(200)).min(1).max(6),
      ownerId: z.string(),
      dependsOn: z.array(z.string()).max(6).optional(),
      priority: z.enum(["high", "normal", "low"]).optional(),
    },
    run: (ctx, a) => {
      const phase = ctx.h.state.run?.phase;
      if (phase !== "hiring" && phase !== "working") throw new RuleError("Tickets can be created once the team is hired.");
      const t = createTicket(ctx.h, ctx.agent.id, a);
      const owner = ctx.h.state.agents[t.ownerId];
      return `Created ${t.key} (id ${t.id}) for ${owner.name} (${owner.title}), status ${t.status}.`;
    },
  },
  {
    name: "review_artifact",
    for: "leads",
    description:
      "Give your verdict on a ticket you review. The verdict applies to all of that ticket's latest artifacts. Use changes_requested with specific notes if acceptance criteria aren't met.",
    shape: {
      artifactId: z.string(),
      verdict: z.enum(["approved", "changes_requested"]),
      notes: z.string().max(800).optional(),
    },
    run: (ctx, a) => {
      const art = ctx.h.state.artifacts[a.artifactId];
      if (!art) throw new RuleError("Unknown artifact id.");
      const t = ctx.h.state.tickets[art.ticketId];
      if (t.reviewerId !== ctx.agent.id && ctx.agent.id !== ORCHESTRATOR_ID) throw new RuleError("You are not the reviewer of this ticket.");
      applyReview(ctx.h, t.id, a.verdict, ctx.agent.id, a.notes);
      return `Recorded: ${t.key} ${a.verdict.replace("_", " ")}.`;
    },
  },
  {
    name: "propose_role",
    for: "orchestrator",
    description:
      "Propose hiring a role for this business, with a one-sentence reason tied to what the CEO said. Use a catalog roleId, or invent a custom role (give title, department and mandate). reportsTo is the roleId of the manager (optional).",
    shape: {
      roleId: z.string(),
      reason: z.string().min(1).max(200),
      reportsTo: z.string().optional(),
      title: z.string().max(60).optional(),
      department: z.enum(deptIds).optional(),
      mandate: z.string().max(300).optional(),
    },
    run: (ctx, a) => {
      const tmpl = ROLES_BY_ID[a.roleId];
      if (!tmpl && (!a.title || !a.department || !a.mandate)) {
        throw new RuleError("Unknown catalog role. For a custom role, also pass title, department and mandate.");
      }
      proposeRole(ctx.h, {
        roleId: a.roleId,
        title: tmpl?.title ?? a.title,
        department: tmpl?.department ?? a.department,
        reason: a.reason,
        reportsTo: a.reportsTo ?? null,
        custom: tmpl ? undefined : { mandate: a.mandate },
      });
      return `Proposed ${tmpl?.title ?? a.title}. Team so far: ${ctx.h.state.proposal.roles.map((r) => r.title).join(", ")}.`;
    },
  },
  {
    name: "withdraw_role",
    for: "orchestrator",
    description: "Remove a previously proposed role from the team proposal.",
    shape: { roleId: z.string(), reason: z.string().max(200) },
    run: (ctx, a) => {
      if (!ctx.h.state.proposal.roles.some((r) => r.roleId === a.roleId)) throw new RuleError("That role isn't proposed.");
      ctx.h.emit("org.role_withdrawn", { roleId: a.roleId, reason: a.reason });
      return "Withdrawn.";
    },
  },
  {
    name: "finalize_org",
    for: "orchestrator",
    description:
      "Finish the team proposal for the CEO to approve. Give the company a short brand name and write the charter in markdown: mission, customer, brand voice, and 3 concrete goals for this launch week.",
    shape: { companyName: z.string().min(1).max(60), charterMarkdown: z.string().min(20).max(6000) },
    run: (ctx, a) => {
      finalizeOrg(ctx.h, a.companyName, a.charterMarkdown);
      return `Proposal ready: ${a.companyName} with ${ctx.h.state.proposal.roles.length} hires. Waiting for CEO approval.`;
    },
  },
  {
    name: "assign_ticket",
    for: "orchestrator",
    description: "Reassign a ticket that hasn't started to another teammate.",
    shape: { ticketId: z.string(), ownerId: z.string() },
    run: (ctx, a) => {
      const t = ticketForAgent(ctx, a.ticketId);
      if (!["todo", "blocked", "changes_requested"].includes(t.status)) throw new RuleError("Only tickets that aren't in progress can be reassigned.");
      const owner = ctx.h.state.agents[a.ownerId];
      if (!owner || owner.id === ORCHESTRATOR_ID) throw new RuleError("Unknown teammate.");
      ctx.h.emit("ticket.assigned", { ticketId: t.id, ownerId: owner.id });
      return `${t.key} now belongs to ${owner.name}.`;
    },
  },
  {
    name: "cancel_ticket",
    for: "orchestrator",
    description: "Cancel a ticket that is no longer needed.",
    shape: { ticketId: z.string(), reason: z.string().max(200) },
    run: (ctx, a) => {
      const t = ticketForAgent(ctx, a.ticketId);
      if (t.status === "in_progress") throw new RuleError("That ticket is being worked on right now.");
      setTicketStatus(ctx.h, t, "cancelled", a.reason);
      return `${t.key} cancelled.`;
    },
  },
  {
    name: "remember",
    for: "all",
    description:
      "Save one durable fact to the company memory so every teammate (and future turns) can use it, e.g. a decision, a price you settled on, or a constraint the CEO gave. One sentence.",
    shape: { fact: z.string().min(3).max(400), kind: z.enum(["decision", "note"]).optional() },
    run: (ctx, a) => {
      remember(ctx.h, ctx.agent.id, a.kind ?? "note", a.fact);
      return "Saved to company memory.";
    },
  },
  {
    name: "recall",
    for: "all",
    description: "Search the company memory (CEO context, feedback, decisions, approved results). Leave query empty to list recent entries.",
    shape: { query: z.string().max(80).optional() },
    run: (ctx, a) => searchMemory(ctx.h, a.query),
  },
  {
    name: "read_upload",
    for: "all",
    description: "Read a text document the CEO uploaded (path like 'uploads/1-price-list.md'). Photos and PDFs can't be read here.",
    shape: { path: z.string().max(200) },
    run: (ctx, a) => {
      const rel = String(a.path).replace(/^\/+/, "");
      const up = ctx.h.state.uploads.find((u) => u.path === rel || u.path.endsWith("/" + rel));
      if (!up) throw new RuleError(`No upload at ${a.path}. Uploads: ${ctx.h.state.uploads.map((u) => u.path).join(", ") || "none"}.`);
      if (up.kind === "image" || up.mime.startsWith("image/")) throw new RuleError("That's a photo; use its filename in the site instead.");
      if (/\.pdf$/i.test(up.path)) throw new RuleError("That's a PDF, which can't be read here. Work from the CEO's brief and the file name.");
      return readText(ctx.h, up.path, 6000);
    },
  },
  {
    name: "get_company_status",
    for: "orchestrator",
    description: "Snapshot of the team, tickets and spend.",
    shape: {},
    run: (ctx) => companyStatus(ctx.h),
  },
];

function allowed(agent: Agent, t: ToolSpec) {
  const isOrch = agent.id === ORCHESTRATOR_ID;
  return t.for === "all" || (t.for === "orchestrator" && isOrch) || (t.for === "leads" && (isOrch || agent.isLead));
}

/** Headless Claude Code (over MCP): per-role list. read_upload isn't needed: it has the Read tool. */
export function toolsFor(agent: Agent): ToolSpec[] {
  return TOOLS.filter((t) => t.name !== "read_upload" && allowed(agent, t));
}

/**
 * Direct API runs: ONE list for every agent of every role, so the start of every request (tools,
 * then the shared system text) is byte-identical and the provider's prompt cache is reused across
 * agents. Permissions are enforced in callTool instead. The ticket is already in the prompt and
 * status lines come from tool calls, so those round trips are dropped.
 */
const API_SKIP = new Set<CompanyToolName>(["get_ticket", "update_status", "read_wiki"]);
export function apiTools(): ToolSpec[] {
  return TOOLS.filter((t) => !API_SKIP.has(t.name));
}

export async function callTool(h: RunHandle, agentId: string, name: CompanyToolName, args: Record<string, unknown>): Promise<ToolResult> {
  const agent = h.state.agents[agentId];
  if (!agent) return { ok: false, text: "Unknown agent." };
  const spec = TOOLS.find((t) => t.name === name && allowed(agent, t));
  if (!spec) return { ok: false, text: `Tool ${name} is not available to your role.` };
  const parsed = z.object(spec.shape).safeParse(args ?? {});
  if (!parsed.success) return { ok: false, text: `Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` };
  try {
    return { ok: true, text: await spec.run({ h, agent }, parsed.data) };
  } catch (err) {
    if (err instanceof RuleError) return { ok: false, text: err.message };
    console.error(`[tool ${name}]`, err);
    return { ok: false, text: `Tool failed: ${(err as Error).message}` };
  }
}

// ───────────────────────────── submit_artifact

function submitArtifact(ctx: ToolCtx, a: any): string {
  const { h, agent } = ctx;
  const t = ticketForAgent(ctx, a.ticketId);
  if (t.ownerId !== agent.id) throw new RuleError(`${t.key} isn't your ticket.`);
  if (t.status !== "in_progress") throw new RuleError(`${t.key} is ${t.status}; you can only submit while working on it.`);
  const kind = a.kind as ArtifactKind;

  let rel: string;
  if (a.content !== undefined && a.content !== null && a.content !== "") {
    if (kind === "video" || kind === "image") throw new RuleError("Video/image artifacts must be submitted with `path`.");
    const fname = path.basename(a.filename || `${slug(a.title)}.${EXT[kind]}`);
    rel = kind === "site" ? "site/index.html" : `artifacts/${fname}`;
    fs.writeFileSync(h.resolveInWorkspace(rel), String(a.content));
  } else if (a.path) {
    const cwd = h.agentDir(agent.id);
    const src = path.isAbsolute(a.path) ? a.path : path.resolve(cwd, a.path);
    const inWorkspace = src.startsWith(h.workspace + path.sep);
    if (!inWorkspace) throw new RuleError("The file must be inside your working directory.");
    if (!fs.existsSync(src) || fs.statSync(src).size === 0) throw new RuleError(`File not found or empty: ${a.path}`);
    if (kind === "site") {
      rel = "site/index.html";
      const siteDir = path.dirname(src);
      // Copy the page plus any sibling assets the developer created next to it.
      for (const f of fs.readdirSync(siteDir)) {
        const from = path.join(siteDir, f);
        if (fs.statSync(from).isFile()) fs.copyFileSync(from, h.resolveInWorkspace(path.join("site", f === path.basename(src) ? "index.html" : f)));
      }
    } else {
      rel = `artifacts/${path.basename(a.filename || src)}`;
      fs.copyFileSync(src, h.resolveInWorkspace(rel));
    }
  } else {
    throw new RuleError("Pass `content` (text kinds) or `path` (files you created).");
  }

  // HR onboarding cards double as the team wiki page.
  if (roleOf(agent).id === "hr" && kind === "markdown") fs.copyFileSync(h.resolveInWorkspace(rel), h.resolveInWorkspace("wiki/team.md"));

  const artifact: Artifact = {
    id: newId("art"),
    ticketId: t.id,
    authorId: agent.id,
    kind,
    title: a.title,
    path: rel,
    summary: a.summary,
    version: t.revision + 1,
    review: { verdict: "pending" },
    createdAt: nowIso(),
  };
  const parsed = parseArtifactData(a.data);
  if (parsed.data) artifact.data = parsed.data;
  h.emit("artifact.submitted", { artifact });
  h.turnArtifacts.get(agent.id)?.add(artifact.id);
  noteArtifact(h, agent.id, artifact.id);
  const note = parsed.error ? ` (The data field was ignored: ${parsed.error}.)` : "";
  return `Submitted “${a.title}” (${artifact.id}) as ${rel}. It goes to review when your turn ends.${note}`;
}
