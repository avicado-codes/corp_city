// Scripted provider: goes through the real runtime, scheduler and company tools, minus the LLM.
// Zero credits. Used for building the UI and as a deterministic test harness.
import fs from "node:fs";
import path from "node:path";
import { DELIVERABLES_BY_ID, ORCHESTRATOR_ID, ROLES_BY_ID, currentArtifacts, type CompanyToolName } from "@corp/shared";
import { config } from "../config.ts";
import { promoArgs, runFfmpeg } from "../runtime/video.ts";
import {
  CANDLE_PRODUCTS,
  brandMd,
  captionsJson,
  complianceMd,
  faqMd,
  opsMd,
  socialMd,
  charterMd,
  companyNameFor,
  copyMd,
  genericDoc,
  pricingCsv,
  pricingMd,
  reportMd,
  researchMd,
  siteHtml,
  teamMd,
} from "../scenarios/candle.ts";
import type { AgentEvent, AgentProvider, TurnInput } from "./types.ts";

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms / Math.max(0.1, config.mockSpeed));
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason ?? new Error("stopped"));
    }, { once: true });
  });

let seq = 0;

/** Small DSL so scripts read like what a real agent would do. */
class Script {
  constructor(private input: TurnInput, readonly signal: AbortSignal, private push: (e: AgentEvent) => void) {}
  wait(ms: number) {
    return sleep(ms, this.signal);
  }
  async think(text: string, ms = 600) {
    for (const chunk of text.match(/.{1,24}(\s|$)/g) ?? [text]) {
      this.push({ kind: "thought", text: chunk });
      await sleep(ms / 6, this.signal);
    }
  }
  async tool(name: string, input: unknown, ms = 700) {
    const id = `mock_${++seq}`;
    this.push({ kind: "tool_started", toolUseId: id, tool: name, input });
    await sleep(ms, this.signal);
    this.push({ kind: "tool_completed", toolUseId: id, ok: true });
  }
  async company(name: CompanyToolName, args: Record<string, unknown>, ms = 400) {
    const id = `mock_${++seq}`;
    this.push({ kind: "tool_started", toolUseId: id, tool: `mcp__company__${name}`, input: args });
    await sleep(ms, this.signal);
    const res = await this.input.callTool(name, args);
    this.push({ kind: "tool_completed", toolUseId: id, ok: res.ok });
    if (!res.ok) console.warn(`[mock] ${name} failed: ${res.text}`);
    return res;
  }
  status(activity: string) {
    return this.company("update_status", { activity }, 150);
  }
}

// ───────────────────────────── pitch

const RULES: { role: string; test: RegExp; reason: string }[] = [
  { role: "market_analyst", test: /sell|market|compet|price|online|launch/i, reason: "We need real competitor prices before we set ours." },
  { role: "cfo", test: /price|money|margin|profit|cost|budget/i, reason: "You want a price that actually makes you money." },
  { role: "copywriter", test: /website|site|brand|sell|online|gift/i, reason: "Every page and post needs words that sell the story." },
  { role: "web_developer", test: /website|site|online|shop|store/i, reason: "You asked for a website to sell online." },
  { role: "video_producer", test: /video|promo|reel/i, reason: "You asked for a promo video from your photos." },
  { role: "social_media", test: /instagram|social|tiktok/i, reason: "You mentioned social channels." },
  { role: "ops_manager", test: /ship|deliver|packag/i, reason: "Shipping and packaging need a plan." },
  { role: "designer", test: /brand|logo|look|identity/i, reason: "A gift brand has to look the part, not just read well." },
  { role: "legal", test: /label|law|legal|safety|complian/i, reason: "Candles carry fire-safety and labelling rules; we check them before the first sale." },
  { role: "support", test: /faq|support|customer service|returns/i, reason: "Gift buyers ask the same questions; answer them before they ask." },
  { role: "hr", test: /onboard|team/i, reason: "A team this size needs proper onboarding from day one." },
];

async function pitch(s: Script, input: TurnInput) {
  const h = input.run;
  const ceo = h.state.messages.filter((m) => m.threadId === "orchestrator" && m.from === "ceo").map((m) => m.text).join(" ");
  await s.think("Reading the pitch and working out what this business needs… ");
  const cap = input.run.state.run!.provider === "mock" ? 8 : 4;
  const wanted = (h.state.run?.deliverables ?? []).map((id) => DELIVERABLES_BY_ID[id]).filter(Boolean);
  let picked: { role: string; reason: string }[];
  if (wanted.length) {
    // The CEO ticked deliverables: one owner per deliverable, reason tied to what they asked for.
    const seen = new Map<string, string>();
    for (const d of wanted) for (const role of d.roles) if (!seen.has(role) && ROLES_BY_ID[role]) seen.set(role, RULES.find((r) => r.role === role)?.reason ?? `You asked for ${d.label.toLowerCase()}.`);
    picked = [...seen].map(([role, reason]) => ({ role, reason })).slice(0, cap);
  } else {
    picked = RULES.filter((r) => r.test.test(ceo)).slice(0, cap);
    if (picked.length === 0) picked = RULES.slice(0, 3);
  }
  for (const r of picked) {
    if (h.state.proposal.roles.some((p) => p.roleId === r.role)) continue;
    await s.think(`${ROLES_BY_ID[r.role].title}: ${r.reason} `, 300);
    await s.company("propose_role", { roleId: r.role, reason: r.reason }, 500);
  }
  const marketing = h.state.proposal.roles.filter((r) => ROLES_BY_ID[r.roleId]?.department === "marketing").length;
  if (marketing >= 3 && h.state.proposal.roles.length < cap && !h.state.proposal.roles.some((r) => r.roleId === "marketing_lead")) {
    await s.company("propose_role", { roleId: "marketing_lead", reason: "Three marketing roles need one owner for brand voice and quality." });
  }
  if (!wanted.length && h.state.proposal.roles.length >= 3 && h.state.proposal.roles.length < cap && !h.state.proposal.roles.some((r) => r.roleId === "hr")) {
    await s.company("propose_role", { roleId: "hr", reason: "A team this size needs proper onboarding from day one." });
  }
  const words = ceo.split(/\s+/).length;
  const needQuestion = words < 18 && !wanted.length && h.pitchRounds <= 1 && !h.skipQuestions;
  if (needQuestion) {
    return "Love it. Quick question so I hire right: who's your main customer, and do you want a website, social media, or both?";
  }
  const name = companyNameFor(ceo);
  await s.think(`Naming the company ${name} and writing the charter. `);
  await s.company("finalize_org", { companyName: name, charterMarkdown: charterMd(name, ceo) }, 700);
  return `Here's your team for ${name}: ${h.state.proposal.roles.length} hires, each picked for something you asked for. Approve and I'll get them started.`;
}

// ───────────────────────────── plan

const PLAN: Record<string, { title: string; description: string; criteria: string[]; after: string[]; priority?: "high" | "normal" }> = {
  market_analyst: { title: "Competitor & price scan", description: "Find 4–6 comparable products with prices and sources. Deliver research.md.", criteria: ["4–6 comparables with price + source", "Typical price range", "3 positioning takeaways"], after: [], priority: "high" },
  hr: { title: "Onboarding packets for the team", description: "One short role card per teammate plus team working agreements. Deliver team.md.", criteria: ["A card per teammate", "3 working agreements"], after: [] },
  copywriter: { title: "Tagline, hero line & product copy", description: "Brand copy for the launch. Deliver copy.md and captions.json.", criteria: ["Tagline + hero line", "One description per product", "Call to action"], after: [], priority: "high" },
  cfo: { title: "Pricing & unit economics", description: "Set prices from the research. Deliver pricing.csv and pricing.md.", criteria: ["Price per product", "Margin ≥ 60%", "Break-even note"], after: ["market_analyst"] },
  video_producer: { title: "15s promo video from the CEO's photos", description: "Ken Burns slideshow with captions. Deliver promo.mp4.", criteria: ["1280x720 MP4", "Uses all photos", "Captions from copy"], after: ["copywriter"] },
  web_developer: { title: "Launch landing page", description: "Single-page site with hero, collection with prices, story and CTA. Deliver site/index.html.", criteria: ["Uses approved copy", "Shows prices", "Responsive"], after: ["copywriter", "cfo"] },
  social_media: { title: "Launch-week social posts", description: "Five posts for launch week. Deliver social-posts.md.", criteria: ["5 posts", "Hashtags", "Posting schedule"], after: ["copywriter"] },
  ops_manager: { title: "Shipping & packaging plan", description: "Packaging, couriers and costs. Deliver ops-plan.md.", criteria: ["Packaging choice", "Courier + cost per order"], after: [] },
  designer: { title: "Brand identity: palette, type & logo", description: "Visual identity for the launch. Deliver brand.md with hex codes, fonts and an SVG logo.", criteria: ["5-colour palette with hex codes", "Headline + body fonts", "Simple SVG logo"], after: ["market_analyst"] },
  legal: { title: "Labelling & safety checklist", description: "What every label and listing must carry before the first sale. Deliver compliance.md.", criteria: ["Checklist of requirements", "What's covered vs to do", "Biggest risk called out"], after: [] },
  editor: { title: "Assemble the business plan", description: "Merge every specialist's draft into one plan. Deliver business-plan.md.", criteria: ["Executive summary", "One section per draft", "Risks and next 30 days"], after: ["market_analyst", "cfo", "copywriter", "designer", "ops_manager", "legal", "support", "social_media"] },
  support: { title: "Customer FAQ & reply templates", description: "Answers to the questions gift buyers ask. Deliver faq.md.", criteria: ["5 FAQs", "Reply templates"], after: ["ops_manager"] },
};

async function plan(s: Script, input: TurnInput) {
  const h = input.run;
  await s.think("Turning the charter goals into tickets and working out who needs whose output… ");
  const agents = Object.values(h.state.agents).filter((a) => a.id !== ORCHESTRATOR_ID);
  const created = new Map<string, string>(); // roleId → ticketId
  const ordered = [...agents].sort((a, b) => (PLAN[a.roleId]?.after.length ?? 0) - (PLAN[b.roleId]?.after.length ?? 0));
  for (const a of ordered) {
    if (a.isLead && a.roleId === "marketing_lead") continue;
    const p = PLAN[a.roleId] ?? { title: `${a.title}: launch deliverable`, description: `Deliver ${a.roleId}.md`, criteria: ["Clear and actionable"], after: [] };
    const dependsOn = p.after.map((r) => created.get(r)).filter(Boolean);
    await s.company("create_ticket", { title: p.title, description: p.description, acceptanceCriteria: p.criteria, ownerId: a.id, dependsOn, priority: p.priority ?? "normal" }, 450);
    const t = h.state.ticketOrder.map((id) => h.state.tickets[id]).find((x) => x.ownerId === a.id);
    if (t) created.set(a.roleId, t.id);
  }
  return `Plan's in: ${created.size} tickets. Research and copy start right away; pricing and the website follow as their inputs land.`;
}

// ───────────────────────────── tickets

async function ticket(s: Script, input: TurnInput) {
  const h = input.run;
  const job = input.job as Extract<TurnInput["job"], { kind: "ticket" }>;
  const t = h.state.tickets[job.ticketId];
  const company = h.state.run?.companyName || "Our company";
  const pitchText = h.state.run?.pitch || h.state.messages.find((m) => m.from === "ceo")?.text || "";
  const submit = (kind: string, title: string, summary: string, extra: Record<string, unknown>) =>
    s.company("submit_artifact", { ticketId: t.id, kind, title, summary, ...extra }, 500);
  await s.company("get_ticket", { ticketId: t.id }, 250);

  switch (input.role.id) {
    case "market_analyst":
      await s.status("Searching competitor prices");
      await s.tool("WebSearch", { query: "handmade soy candle 8 oz price" }, 1400);
      await s.tool("WebSearch", { query: "etsy soy candle gift set price" }, 1200);
      await s.tool("WebFetch", { url: "https://www.etsy.com/search?q=soy+candle" }, 900);
      await s.think("Handmade 8 oz soy sits at $20–28; gifting dominates the top listings. ");
      await submit("markdown", "Market research", "5 comparables, $20–28 typical range, gifting is the wedge.", { filename: "research.md", content: researchMd(pitchText) });
      return "Research is in: handmade soy candles sell for $20–28, and gifting is the angle that wins.";
    case "hr": {
      await s.status("Writing onboarding cards");
      const team = Object.values(h.state.agents).filter((a) => a.id !== ORCHESTRATOR_ID).map((a) => ({ name: a.name, title: a.title, reportsTo: h.state.agents[a.reportsTo ?? ""]?.name ?? "CEO" }));
      await s.think("One card per hire, plus how we work together. ");
      await submit("markdown", "Team onboarding", `Role cards for ${team.length} teammates and 3 working agreements.`, { filename: "team.md", content: teamMd(team) });
      return "Everyone's onboarded with a role card.";
    }
    case "copywriter": {
      await s.status(t.revision > 0 ? "Revising for the feedback" : "Drafting the tagline");
      await s.think(t.revision > 0 ? `Feedback: “${t.feedback ?? ""}”. Leaning into gifting… ` : "Warm, honest, a little poetic. Trying taglines… ", 900);
      await s.wait(900);
      await submit("markdown", `Launch copy v${t.revision + 1}`, t.revision > 0 ? "Gift-led tagline, hero line and product copy." : "Tagline, hero line, product copy and CTA.", { filename: "copy.md", content: copyMd(company, t.revision, t.feedback) });
      if (Object.values(h.state.agents).some((a) => a.roleId === "video_producer")) {
        await submit("json", "Video captions", "3 on-screen captions.", { filename: "captions.json", content: captionsJson(t.revision) });
      }
      return t.revision > 0 ? "Revised with a gifting angle: “The gift they'll light again and again.”" : "Copy's ready for review.";
    }
    case "cfo":
      await s.status("Building the price list");
      await s.think("Unit costs: wax, wick, jar, label, box… pricing above the Etsy median. ");
      await s.company("recall", { query: "price" }, 300);
      await s.tool("Read", { file_path: "research.md" }, 700);
      await submit("csv", "Price list", "Singles $22–24, Gift Trio $58.", {
        filename: "pricing.csv",
        content: pricingCsv(),
        // Structured data rides along, as live agents are asked to do: the UI draws it directly.
        data: JSON.stringify({ type: "economics", items: CANDLE_PRODUCTS.map((p) => ({ item: p.name, cost: p.unitCost, price: p.price })), breakEven: { units: 15, unit: "candles" } }),
      });
      await submit("markdown", "Pricing rationale", "~70% margin, break-even at 15 candles.", { filename: "pricing.md", content: pricingMd() });
      await s.company("remember", { fact: "Final prices: singles $22–24, Gift Trio $58 (about 70% margin).", kind: "decision" }, 300);
      return "Prices set: $22–24 singles, $58 trio, about 70% margin.";
    case "video_producer": {
      await s.status("Rendering the promo video");
      const cwd = input.cwd;
      const captions: string[] = JSON.parse(captionsJson(0));
      const photos = h.state.uploads.slice(0, 3).map((u) => h.resolveInWorkspace(u.path));
      const caps = photos.map((_, i) => {
        const f = path.join(cwd, `caption-${i + 1}.txt`);
        fs.writeFileSync(f, captions[i] ?? "");
        return f;
      });
      if (photos.length === 0) return "No photos uploaded, so there's nothing to render yet.";
      await s.tool("Bash", { command: "ffmpeg …" }, 300);
      const r = await runFfmpeg(promoArgs(photos, caps, path.join(cwd, "promo.mp4")), cwd);
      if (!r.ok) return `ffmpeg failed: ${r.stderr.slice(0, 200)}`;
      await submit("video", "Promo video", "13s slideshow with captions.", { path: "promo.mp4" });
      return "Promo video rendered.";
    }
    case "web_developer": {
      await s.status("Building the landing page");
      const copyT = Object.values(h.state.tickets).find((x) => h.state.agents[x.ownerId]?.roleId === "copywriter");
      const rev = copyT?.revision ?? 0;
      const copy = copyMd(company, rev, copyT?.feedback);
      const pick = (label: string) => new RegExp(`\\*\\*${label}:\\*\\* (.+)`).exec(copy)?.[1] ?? "";
      await s.tool("Write", { file_path: "index.html" }, 1500);
      const html = siteHtml({
        company,
        tagline: pick("Tagline"),
        hero: pick("Hero"),
        cta: pick("Call to action") || "Shop now",
        products: CANDLE_PRODUCTS,
        photos: h.state.uploads.map((u) => u.path),
        hasVideo: Object.values(h.state.agents).some((a) => a.roleId === "video_producer"),
      });
      fs.writeFileSync(path.join(input.cwd, "index.html"), html);
      await s.tool("Edit", { file_path: "index.html" }, 700);
      await submit("site", "Landing page", "Hero, collection with prices, story, CTA.", { path: "index.html" });
      return "Landing page is live in the preview.";
    }
    case "orchestrator": {
      await s.status("Writing the launch report");
      const arts = h.state.artifactOrder.map((id) => h.state.artifacts[id]).filter((a) => a.review.verdict === "approved");
      const costLines = Object.entries(h.state.ledger.byDepartment).map(([d, v]) => `- ${d}: $${(v ?? 0).toFixed(3)}`);
      await s.think("Pulling together everything the team shipped… ");
      await submit("markdown", "Launch report", "Everything shipped, key numbers, cost and next steps.", { filename: "launch-report.md", content: reportMd(company, arts, costLines, h.state.ledger.totalUsd) });
      return "Launch report is ready.";
    }
    case "designer":
      await s.status("Picking the palette");
      await s.tool("Read", { file_path: "research.md" }, 600);
      await s.think("Warm wax, an ember accent, smoked plum for type. One-line flame logo. ", 900);
      await s.status("Drawing the logo");
      await s.tool("Write", { file_path: "logo.svg" }, 900);
      await submit("markdown", "Brand identity", "5-colour palette, Fraunces + Inter, one-line flame logo.", { filename: "brand.md", content: brandMd(company, pitchText) });
      await s.company("remember", { fact: "Brand palette: Poured Wax #F3E9DC, Ember #C2571A, Smoked Plum #4A2C3A. Fonts: Fraunces + Inter.", kind: "decision" }, 300);
      return "Brand is set: poured-wax base, ember accent, a one-line flame logo.";
    case "social_media":
      await s.status("Planning launch week");
      await s.tool("Read", { file_path: "copy.md" }, 600);
      await s.tool("WebSearch", { query: "best time to post instagram gift shoppers" }, 1100);
      await s.think("Five posts, Monday reveal to Friday giveaway, 7:30 pm slots. ", 800);
      await submit("markdown", "Launch-week social plan", "5 posts Mon–Fri: reveal, scents, behind the pour, Gift Trio, giveaway.", { filename: "social-posts.md", content: socialMd(company) });
      return "Launch week is planned: five posts, ending on a Gift Trio giveaway.";
    case "ops_manager":
      await s.status("Comparing couriers");
      await s.tool("WebSearch", { query: "USPS ground advantage 1 lb rate" }, 1200);
      await s.tool("WebSearch", { query: "kraft candle mailer honeycomb wrap price" }, 1000);
      await s.think("Economy by default; free shipping over $50 so the trio ships free. ", 800);
      await submit("markdown", "Shipping & packaging plan", "4 options from $0 to $9.85; free shipping over $50.", { filename: "ops-plan.md", content: opsMd(company) });
      return "Shipping sorted: $5.40 economy by default, free over $50.";
    case "legal":
      await s.status("Checking labelling rules");
      await s.tool("WebSearch", { query: "candle label requirements ASTM F2058 warning" }, 1300);
      await s.tool("WebFetch", { url: "https://www.astm.org/f2058-07r19.html" }, 900);
      await s.think("Four things covered, four to do. The fire warning is the one that matters. ", 800);
      await submit("markdown", "Labelling & safety checklist", "8 requirements: 4 covered, 4 to do. Add the fire warning first.", { filename: "compliance.md", content: complianceMd(company) });
      return "Compliance checked: 4 of 8 covered; add the fire-safety warning before the first sale.";
    case "support":
      await s.status("Writing the FAQ");
      await s.tool("Read", { file_path: "ops-plan.md" }, 600);
      await s.think("Burn time, tunnelling, gifting, breakage, ingredients. ", 800);
      await submit("markdown", "Customer support playbook", "5 FAQs and 2 reply templates.", { filename: "faq.md", content: faqMd(company) });
      return "FAQ and reply templates are ready.";
    case "editor": {
      // Stitch the real drafts together, so the demo shows one document made by several agents.
      await s.status("Reading the drafts");
      const drafts = t.dependsOn.flatMap((d) => currentArtifacts(h.state, d)).filter((a) => a.kind === "markdown");
      for (const d of drafts) await s.tool("Read", { file_path: d.path }, 350);
      await s.status("Assembling the business plan");
      await s.think("One voice, every number kept, risks and next steps at the end. ", 900);
      const sections = drafts.map((d) => {
        const body = readWorkspaceText(h, d.path).replace(/^# .*\n+/, "").replace(/^(#{1,2}) /gm, "### ");
        return `## ${d.title}\n\n_Drafted by ${h.state.agents[d.authorId]?.name ?? "the team"}, ${h.state.agents[d.authorId]?.title ?? ""}._\n\n${body.trim()}`;
      });
      const doc = [
        `# ${company}: business plan`,
        "",
        `${company} sells small-batch products to gift buyers online. This plan brings together ${drafts.length} specialist drafts: the market, the numbers and how we deliver. Each section names who drafted it.`,
        "",
        ...sections.flatMap((x) => [x, ""]),
        "## Risks",
        "",
        "- Prices sit above mass-market options, so the gifting story has to carry the premium.",
        "- Shipping breakage eats margin; packaging is not optional.",
        "- A single maker caps volume; plan batches around the holiday peak.",
        "",
        "## Next 30 days",
        "",
        "1. Lock prices and margins from the pricing section.",
        "2. Order packaging for the first 100 orders.",
        "3. Publish the landing page and collect the first 50 emails.",
        "4. Run the launch-week posts.",
        "5. Review sales after two weeks and adjust the range.",
      ].join("\n");
      await submit("markdown", "Business plan", `One plan assembled from ${drafts.length} drafts, with risks and a 30-day plan.`, { filename: "business-plan.md", content: doc, data: JSON.stringify({ type: "key_numbers", items: [`${drafts.length} drafts merged`, `${doc.split(/\s+/).length} words`, "5 next steps"] }) });
      return "The business plan is assembled.";
    }
    default:
      await s.status(`Working on ${t.key}`);
      await s.company("recall", {}, 300);
      await s.tool("WebSearch", { query: `${input.role.title.toLowerCase()} best practices small business` }, 1200);
      await s.think("Drafting… ", 900);
      await s.status(`Writing the ${input.role.title.toLowerCase()} deliverable`);
      await s.wait(900);
      await submit("markdown", t.title, `Deliverable for ${t.key}.`, { filename: `${input.role.id}.md`, content: genericDoc(t.title, input.role.title) });
      return "Done.";
  }
}

async function review(s: Script, input: TurnInput) {
  const h = input.run;
  const job = input.job as Extract<TurnInput["job"], { kind: "review" }>;
  const arts = currentArtifacts(h.state, job.ticketId);
  await s.think("Checking it against the acceptance criteria and brand voice… ", 900);
  if (arts[0]) await s.company("review_artifact", { artifactId: arts[0].id, verdict: "approved", notes: "On brand and meets the criteria." });
  return "Approved.";
}

async function message(_s: Script, input: TurnInput) {
  const job = input.job as Extract<TurnInput["job"], { kind: "message" }>;
  const m = input.run.state.messages.find((x) => x.id === job.messageId);
  const t = input.agent.currentTicketId ? input.run.state.tickets[input.agent.currentTicketId] : null;
  if (input.agent.id === ORCHESTRATOR_ID) return `On it. Everyone's moving: ${Object.values(input.run.state.tickets).filter((x) => x.status === "done").length} tickets done so far. I'll flag anything that needs you.`;
  return t ? `Working on ${t.key} “${t.title}” now; I'll keep “${m?.text.slice(0, 40)}” in mind.` : `Noted: “${m?.text.slice(0, 60)}”.`;
}

export const mockProvider: AgentProvider = {
  name: "mock",
  async *startTurn(input: TurnInput, signal: AbortSignal): AsyncIterable<AgentEvent> {
    const started = Date.now();
    const queue: AgentEvent[] = [];
    let wake: (() => void) | null = null;
    let done = false;
    let result = "";
    let error: string | undefined;
    const push = (e: AgentEvent) => {
      queue.push(e);
      wake?.();
    };
    const s = new Script(input, signal, push);
    push({ kind: "session", sessionId: `mock-${input.agent.id}`, model: `mock-${input.role.model}` });
    const run = async () => {
      try {
        switch (input.job.kind) {
          case "pitch": result = await pitch(s, input); break;
          case "plan": result = await plan(s, input); break;
          case "ticket": result = input.job.nudge ? "Submitted." : await ticket(s, input); break;
          case "review": result = await review(s, input); break;
          case "message": await sleep(700, signal); result = await message(s, input); break;
        }
      } catch (err) {
        error = (err as Error).message;
      } finally {
        done = true;
        wake?.();
      }
    };
    void run();
    while (true) {
      while (queue.length) yield queue.shift()!;
      if (done) break;
      await new Promise<void>((r) => (wake = r));
      wake = null;
    }
    if (signal.aborted) throw signal.reason ?? new Error("stopped");
    const cost = input.role.model === "haiku" ? 0.004 + Math.random() * 0.006 : 0.015 + Math.random() * 0.025;
    yield {
      kind: "turn_completed",
      ok: !error,
      result,
      costUsd: Number(cost.toFixed(4)),
      durationMs: Date.now() - started,
      numTurns: 3,
      sessionId: `mock-${input.agent.id}`,
      error,
    };
  },
};

function readWorkspaceText(h: TurnInput["run"], rel: string): string {
  try {
    return fs.readFileSync(h.resolveInWorkspace(rel), "utf8");
  } catch {
    return "";
  }
}
