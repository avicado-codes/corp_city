// Prompt builders for every turn purpose. See docs/05-agent-runtime.md §4.3.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  DELIVERABLES_BY_ID,
  DEPARTMENTS,
  ORCHESTRATOR_ID,
  ROLE_CATALOG,
  ARTIFACT_DATA_HINT,
  ROLE_DATA_TYPE,
  currentArtifacts,
  type Agent,
  type RoleTemplate,
} from "@corp/shared";
import { config, liveLimits } from "../config.ts";
import type { Job, RunHandle } from "../runHandle.ts";
import { companyStatus, describeTicket } from "./tools.ts";
import { promoCommandForPrompt } from "./video.ts";
import { deptName } from "./workflow.ts";
import { memoryForPrompt } from "./memory.ts";

const managerName = (h: RunHandle, a: Agent) => {
  if (!a.reportsTo) return "the CEO (the founder)";
  const m = h.state.agents[a.reportsTo];
  return m ? `${m.name}, the ${m.title}` : "the CEO";
};

const isApi = (h: RunHandle) => h.state.run?.provider === "api";

/**
 * The system prompt in two parts. `shared` is identical for every agent in the session, so a model
 * API can cache it once and reuse it for every turn of every agent (it goes first, after the tool
 * list, which is also shared on api runs). `own` is this agent's identity and role. Memory is not
 * here: it changes all the time, so it goes at the end of the turn prompt.
 */
export function systemParts(h: RunHandle, agent: Agent, role: RoleTemplate): { shared: string; own: string } {
  const company = h.state.run?.companyName || "a new company";
  const tools = isApi(h) ? "the company tools" : "the mcp__company__* tools";
  const shared = [
    `You work at ${company}, a company run by a solo founder (the CEO) inside Corp City.`,
    "",
    "How you work:",
    `- You act on the company ONLY through ${tools}. Work is real only once submit_artifact succeeds; never claim you did something you didn't submit.`,
    "- Some tools are for leads or the Chief of Staff only; use the ones your role needs.",
    "- Be fast and concise. Finish each ticket with a small number of tool calls. Don't ask for confirmation.",
    "- If you're genuinely blocked, use ask_manager once, then continue with your best judgment.",
    "- The company has a shared memory (in your prompt, and via recall). Respect every CEO context and feedback entry. Use remember to save decisions teammates will need (e.g. final prices).",
    isApi(h) ? "- You have no web access: use what you know, and say when a figure is an estimate." : "",
    "- Your final reply text is shown to the CEO: one or two plain sentences, no markdown headings.",
  ];
  if (h.state.proposal.charterPath) shared.push("", "Company charter:", readSafe(h, h.state.proposal.charterPath, 2500));
  const mandate = agent.customMandate ?? role.mandate;
  const own = [`You are ${agent.name}, the ${agent.title}. You report to ${managerName(h, agent)}. Your mandate: ${mandate}`];
  if (role.instructions) own.push("", `Role specifics: ${role.instructions}`);
  return { shared: shared.filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n"), own: own.join("\n") };
}

export function systemPrompt(h: RunHandle, agent: Agent, role: RoleTemplate): string {
  const p = systemParts(h, agent, role);
  return `${p.shared}\n\n${p.own}`;
}

function readSafe(h: RunHandle, rel: string, max: number) {
  try {
    return fs.readFileSync(h.resolveInWorkspace(rel), "utf8").slice(0, max);
  } catch {
    return "(not available)";
  }
}

function uploadsList(h: RunHandle) {
  return h.state.uploads
    .map((u) =>
      isApi(h)
        ? `- ${u.path} (${u.originalName}, ${u.kind === "document" ? "document: read it with read_upload" : "photo"})`
        : `- ${h.resolveInWorkspace(u.path)} (${u.originalName}, ${u.kind === "document" ? "document: open it with Read" : "photo"})`,
    )
    .join("\n");
}

const isImage = (u: { kind?: string; mime: string }) => (u.kind ? u.kind === "image" : u.mime.startsWith("image/"));

function deliverablesList(h: RunHandle) {
  const ids = h.state.run?.deliverables ?? [];
  return ids
    .map((id) => DELIVERABLES_BY_ID[id])
    .filter(Boolean)
    .map((d) => `- ${d.label}: ${d.description} (usually: ${d.roles.join(" + ")})`)
    .join("\n");
}

function catalogList(h: RunHandle) {
  // Video needs ffmpeg on this machine through Claude Code's Bash tool: headless runs only.
  return ROLE_CATALOG.filter((r) => r.id !== "orchestrator" && !(isApi(h) && r.id === "video_producer"))
    .map((r) => `- ${r.id}: ${r.title} (${r.department}) — ${r.mandate}`)
    .join("\n");
}

function unansweredCeoMessages(h: RunHandle) {
  const thread = h.state.messages.filter((m) => m.threadId === "orchestrator");
  let lastReply = -1;
  thread.forEach((m, i) => {
    if (m.from === ORCHESTRATOR_ID) lastReply = i;
  });
  return thread.slice(lastReply + 1).filter((m) => m.from === "ceo");
}

export function pitchPrompt(h: RunHandle, forceFinalize: boolean): string {
  const msgs = unansweredCeoMessages(h).map((m) => `CEO: ${m.text}`).join("\n") || "CEO: (no new message)";
  const proposal = h.state.proposal.roles.map((r) => `- ${r.roleId} — ${r.reason}`).join("\n") || "(empty)";
  const round = h.pitchRounds;
  return [
    `[Pitch conversation, round ${round} of ${config.maxQuestionRounds + 1}]`,
    msgs,
    "",
    `Files the CEO uploaded:\n${uploadsList(h) || "(none)"}`,
    "",
    `Deliverables the CEO asked for:\n${deliverablesList(h) || "(not specified: infer from the pitch)"}`,
    "",
    `Current team proposal:\n${proposal}`,
    "",
    `Role catalog (roleId: title (department) — mandate):\n${catalogList(h)}`,
    "",
    "Your job right now, as Chief of Staff:",
    "- Every requested deliverable needs a role that owns it. Don't add roles for deliverables nobody asked for.",
    `- Work out what this specific business needs. As soon as a need is clear, call propose_role once per role, each with a reason that ties to what the CEO said. Pick the smallest team that delivers what the CEO asked for: at most ${liveLimits(h.state.run!.provider).maxHires} hires. Only include marketing_lead if you hire 3+ marketing roles. Don't hire roles the CEO didn't ask for (e.g. no video_producer unless they asked for a video).`,
    "- Hires happen only after the CEO approves, so propose freely and withdraw if you change your mind.",
    forceFinalize
      ? "- You MUST call finalize_org in this turn, using your best judgment for anything still unclear."
      : "- If you truly can't pick roles yet, ask at most 2 short questions in your reply (end it with a question mark). Otherwise, or if the CEO says to just build it, call finalize_org now with a short brand name and a charter. The CEO only sees the Approve button after finalize_org, so never end a turn with proposed roles and no finalize_org unless you asked a question.",
    "- Then reply to the CEO in 1-3 short, warm sentences (no headings, no lists).",
  ].join("\n");
}

export function planPrompt(h: RunHandle): string {
  const team = h.state.agentOrder
    .map((id) => h.state.agents[id])
    .filter((a) => a.id !== ORCHESTRATOR_ID)
    .map((a) => `- ${a.id}: ${a.name}, ${a.title} (${deptName(a.department)}), reports to ${managerName(h, a)}`)
    .join("\n");
  const roles = new Set(Object.values(h.state.agents).map((a) => a.roleId));
  const contracts: string[] = [];
  if (roles.has("video_producer")) contracts.push("The Video Producer makes promo.mp4 from the CEO's photos plus on-screen captions from the Copywriter's captions.json, so the video ticket depends on the copy ticket.");
  if (roles.has("web_developer") && roles.has("video_producer")) contracts.push("The landing page embeds the video by the fixed path ../artifacts/promo.mp4, so the website ticket depends on copy and pricing but NOT on the video. They run in parallel.");
  else if (roles.has("web_developer")) contracts.push("The landing page uses the CEO's photos directly from ../uploads/ and depends on the copy (and pricing, if there is a CFO).");
  if (roles.has("cfo") && roles.has("market_analyst")) contracts.push("Pricing depends on the market research.");
  if (roles.has("editor")) contracts.push("The business plan is written by several people: each specialist's ticket drafts their section of the plan (market, financials, operations…) in their usual file, and the Plan Editor's ticket depends on ALL of those drafting tickets and assembles them into business-plan.md.");
  return [
    "The CEO approved the team. Plan the launch work now.",
    "",
    `Team (use these ids as ownerId):\n${team}`,
    "",
    `Files uploaded by the CEO:\n${uploadsList(h) || "(none)"}`,
    `\nDeliverables the CEO asked for (each must be covered by a ticket):\n${deliverablesList(h) || "(see the charter)"}`,
    contracts.length ? `\nFile contracts:\n${contracts.map((c) => `- ${c}`).join("\n")}` : "",
    "",
    "Rules:",
    "- Call create_ticket for each piece of work: usually exactly one ticket per hire (Marketing Lead gets none: they review). Create dependencies first, then pass their returned ids in dependsOn.",
    "- Each ticket must be finishable in a few minutes, with 2-4 concrete acceptance criteria and a description that says which file(s) to deliver.",
    "- Maximize parallel work: only add a dependency when one person truly needs another's output.",
    "- Don't create a ticket for yourself; you'll automatically get the final launch-report ticket.",
    "- Finish with a 1-2 sentence summary for the CEO.",
  ].join("\n");
}

function ensurePhotos(h: RunHandle): string[] {
  let photos = h.state.uploads.filter(isImage).map((u) => h.resolveInWorkspace(u.path));
  if (photos.length > 0) return photos.slice(0, 3);
  // No uploads: make tasteful placeholder "photos" so the video still renders.
  const colors = ["0x8a5a44", "0x5c6b4f", "0x3d4f6b"];
  photos = colors.map((c, i) => {
    const out = h.resolveInWorkspace(`uploads/placeholder-${i + 1}.jpg`);
    if (!fs.existsSync(out)) {
      spawnSync(config.ffmpegBin, ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${c}:s=1600x1000`, "-vf", "drawbox=x=650:y=250:w=300:h=500:color=0xf3e6cf:t=fill", "-frames:v", "1", out]);
    }
    return out;
  });
  return photos;
}

function roleTicketGuide(h: RunHandle, agent: Agent, role: RoleTemplate): string {
  switch (role.id) {
    case "video_producer": {
      const photos = ensurePhotos(h);
      return [
        "How to make the video:",
        `1. With the Write tool, create ${photos.map((_, i) => `caption-${i + 1}.txt`).join(", ")} in your working directory, one caption each (plain text, no quotes, max 32 characters), taken from captions.json in your inputs.`,
        "2. Run this exact command with Bash from your working directory (it's tested; only change it if it fails):",
        "```",
        promoCommandForPrompt(photos),
        "```",
        "3. Call submit_artifact with kind 'video', title 'Promo video', path 'promo.mp4', and a one-line summary.",
        "Only ffmpeg commands are allowed in Bash.",
      ].join("\n");
    }
    case "web_developer": {
      const hasVideo = Object.values(h.state.agents).some((a) => a.roleId === "video_producer");
      return [
        "How to build the site:",
        isApi(h)
          ? "- Write ONE self-contained HTML page: inline CSS, no external scripts, no external fonts or images (system font stack is fine). Keep it under ~250 lines."
          : "- Write ONE self-contained index.html in your working directory: inline CSS, no external scripts, no external fonts or images (system font stack is fine).",
        hasVideo
          ? "- Sections: hero with brand name + tagline, the promo video `<video src=\"../artifacts/promo.mp4\" autoplay muted loop playsinline controls>` (it will exist even if not rendered yet), products with prices from the pricing inputs, a short about/story, and a call to action (mailto: link)."
          : "- Sections: hero with brand name + tagline and the first photo, a product grid with prices from the pricing inputs (one photo per product), a short about/story, and a call to action (mailto: link).",
        `- Show the CEO's photos with <img src="../uploads/FILENAME">: ${h.state.uploads.filter(isImage).map((u) => path.basename(u.path)).join(", ") || "none uploaded (use CSS gradients instead)"}.`,
        "- Make it look premium and warm: generous spacing, a tasteful palette that fits the brand, responsive layout.",
        isApi(h)
          ? "- Then call submit_artifact with kind 'site', title 'Landing page', filename 'index.html', and the whole page as `content`."
          : "- Then call submit_artifact with kind 'site', title 'Landing page', path 'index.html'.",
      ].join("\n");
    }
    default:
      return "";
  }
}

export function ticketPrompt(h: RunHandle, agent: Agent, role: RoleTemplate, ticketId: string, nudge: boolean): string {
  const t = h.state.tickets[ticketId];
  if (nudge) {
    return `You ended your turn without a successful submit_artifact for ticket ${t.key} (id ${t.id}). Submit your deliverable now with submit_artifact; if something failed, fix it quickly or submit what you have.`;
  }
  const parts = [describeTicket(h, ticketId)];
  if (t.kind === "report") {
    const s = h.state;
    const byDept = Object.entries(s.ledger.byDepartment)
      .map(([d, v]) => `- ${DEPARTMENTS[d as keyof typeof DEPARTMENTS]?.name ?? d}: $${(v ?? 0).toFixed(3)}`)
      .join("\n");
    const allArts = s.artifactOrder
      .map((id) => s.artifacts[id])
      .filter((a) => a.review.verdict === "approved")
      .map((a) => `- ${a.title} (${a.kind}) → ${a.path}: ${a.summary}`)
      .join("\n");
    parts.push(`All approved artifacts:\n${allArts}`, `API-equivalent cost by department so far:\n${byDept}\nTotal: $${s.ledger.totalUsd.toFixed(3)}`);
    parts.push("Submit launch-report.md with submit_artifact (kind markdown, filename launch-report.md).");
  }
  const guide = roleTicketGuide(h, agent, role);
  if (guide) parts.push(guide);
  if (t.revision > 0) {
    // Headless runs resume the agent's own session for a revision; api runs are stateless, so show
    // the previous version instead (a digest, not the whole conversation).
    if (isApi(h)) {
      const prev = h.state.artifactOrder.map((id) => h.state.artifacts[id]).filter((a) => a.ticketId === t.id && a.version === t.revision);
      const body = prev.map((a) => `${a.title} (${a.kind}):\n\`\`\`\n${a.kind === "site" ? readSafe(h, a.path, 6000) : readSafe(h, a.path, 2500)}\n\`\`\``).join("\n\n");
      if (body) parts.push(`Your previous version:\n${body}`);
    }
    parts.push(`This is revision ${t.revision}. Address the feedback above specifically, then resubmit all deliverables of this ticket.`);
  }
  const dataType = ROLE_DATA_TYPE[role.id];
  if (dataType && t.kind === "work") {
    parts.push(`With your main deliverable, also pass \`data\`: a JSON string with the key numbers or items, shaped like ${ARTIFACT_DATA_HINT[dataType]}. The CEO's dashboard draws it.`);
  }
  parts.push(`When done, call submit_artifact for ticket id ${t.id}.`);
  return parts.join("\n\n");
}

export function reviewPrompt(h: RunHandle, ticketId: string): string {
  const t = h.state.tickets[ticketId];
  const arts = currentArtifacts(h.state, ticketId);
  const body = arts
    .map((a) => {
      const content =
        a.kind === "video" || a.kind === "image" || a.kind === "site"
          ? `(binary/site file at ${a.path}, ${safeSize(h, a.path)})`
          : "```\n" + readSafe(h, a.path, 4000) + "\n```";
      return `Artifact ${a.id}: ${a.title} (${a.kind}) — ${a.summary}\n${content}`;
    })
    .join("\n\n");
  return [
    `Review request: ${t.key} “${t.title}” by ${h.state.agents[t.ownerId]?.name}.`,
    `Acceptance criteria:\n${t.acceptanceCriteria.map((c) => `- ${c}`).join("\n")}`,
    body,
    `Call review_artifact once with artifactId ${arts[0]?.id ?? "(none)"}. Approve if the criteria are met; request changes only for real problems, with specific notes. Be quick.`,
  ].join("\n\n");
}

function safeSize(h: RunHandle, rel: string) {
  try {
    return `${Math.round(fs.statSync(h.resolveInWorkspace(rel)).size / 1024)} KB`;
  } catch {
    return "missing";
  }
}

export function messagePrompt(h: RunHandle, agent: Agent, messageId: string): string {
  const m = h.state.messages.find((x) => x.id === messageId);
  const from = m?.from === "ceo" ? "The CEO" : h.state.agents[m?.from ?? ""]?.name ?? "A teammate";
  const parts = [`${from} says: ${m?.text ?? "(message missing)"}`];
  if (agent.id === ORCHESTRATOR_ID) {
    parts.push(companyStatus(h));
    parts.push("If they're asking for changes, act with your tools (create_ticket, assign_ticket, cancel_ticket). Then reply directly in 1-4 sentences.");
  } else {
    const t = agent.currentTicketId ? h.state.tickets[agent.currentTicketId] : null;
    if (t) parts.push(`Your current ticket: ${t.key} “${t.title}” (${t.status}).`);
    parts.push("Reply directly in 1-3 sentences, in character. Don't start new work unless asked.");
  }
  return parts.join("\n\n");
}

function jobPrompt(h: RunHandle, agent: Agent, role: RoleTemplate, job: Job): string {
  switch (job.kind) {
    case "pitch":
      return pitchPrompt(h, h.pitchRounds > config.maxQuestionRounds || h.skipQuestions);
    case "plan":
      return planPrompt(h);
    case "ticket":
      return ticketPrompt(h, agent, role, job.ticketId, !!job.nudge);
    case "review":
      return reviewPrompt(h, job.ticketId);
    case "message":
      return messagePrompt(h, agent, job.messageId);
  }
}

/** The turn prompt: the job first, then the company memory (it changes most, so it goes last). */
export function buildPrompt(h: RunHandle, agent: Agent, role: RoleTemplate, job: Job): string {
  const body = jobPrompt(h, agent, role, job);
  if (job.kind === "ticket" && job.nudge) return body;
  const mem = memoryForPrompt(h, agent);
  return mem ? `${body}\n\nCompany memory:\n${mem}` : body;
}
