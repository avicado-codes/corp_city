// Role catalog. See docs/05-agent-runtime.md §2.
import type { Department, DepartmentId, RoleTemplate } from "./domain.ts";

export const DEPARTMENTS: Record<DepartmentId, Department> = {
  exec: { id: "exec", name: "Exec suite", color: "var(--dept-exec)" },
  people: { id: "people", name: "People", color: "var(--dept-people)" },
  finance: { id: "finance", name: "Finance", color: "var(--dept-finance)" },
  research: { id: "research", name: "Research", color: "var(--dept-research)" },
  marketing: { id: "marketing", name: "Marketing", color: "var(--dept-marketing)" },
  engineering: { id: "engineering", name: "Engineering", color: "var(--dept-engineering)" },
  ops: { id: "ops", name: "Operations", color: "var(--dept-ops)" },
};

const text = (over: Partial<RoleTemplate> & Pick<RoleTemplate, "id" | "title" | "department" | "mandate" | "deliverables">): RoleTemplate => ({
  builtinTools: [],
  allowedTools: [],
  model: "haiku",
  effort: "low",
  budgetUsd: 0.6,
  turnBudgetUsd: 0.3,
  ...over,
});

export const ROLE_CATALOG: RoleTemplate[] = [
  text({
    id: "orchestrator",
    title: "Chief of Staff",
    department: "exec",
    mandate:
      "Understand the CEO's business, design the smallest team that can deliver the CEO's goals, plan the work as tickets, keep everyone unblocked, and report back to the CEO.",
    deliverables: ["wiki/company.md", "launch-report.md"],
    model: "sonnet",
    effort: "low",
    budgetUsd: 2,
    turnBudgetUsd: 0.8,
    isLead: true,
  }),
  text({
    id: "market_analyst",
    title: "Market Analyst",
    department: "research",
    mandate: "Research competitors, prices and customer expectations, and cite sources.",
    deliverables: ["research.md"],
    builtinTools: ["WebSearch", "WebFetch"],
    allowedTools: ["WebSearch", "WebFetch"],
    budgetUsd: 0.8,
    turnBudgetUsd: 0.5,
    instructions:
      "Do at most 3 web searches. Produce research.md: 4-6 competitor or comparable products with price and source URL, the typical price range, and 3 takeaways for our positioning.",
  }),
  text({
    id: "cfo",
    title: "CFO",
    department: "finance",
    mandate: "Own pricing, unit economics and the company budget.",
    deliverables: ["pricing.csv", "pricing.md"],
    instructions:
      "Submit two artifacts: pricing.csv (columns: item,unit_cost,price,margin_pct; one row per product or bundle) and pricing.md (recommended prices, a one-paragraph rationale grounded in the research, and a simple break-even note). Keep numbers realistic for a small home business.",
  }),
  text({
    id: "hr",
    title: "Head of People",
    department: "people",
    mandate: "Onboard every hire with a clear role card and keep the team healthy.",
    deliverables: ["team.md"],
    instructions:
      "Submit team.md: one short onboarding card per team member (name, role, mission in one line, what they deliver, who they report to) plus 3 team working agreements. Keep it under 300 words.",
  }),
  text({
    id: "marketing_lead",
    title: "Marketing Lead",
    department: "marketing",
    mandate: "Own the brand voice and the quality of all marketing output; review copy and video.",
    deliverables: ["reviews"],
    model: "sonnet",
    budgetUsd: 0.8,
    turnBudgetUsd: 0.4,
    isLead: true,
  }),
  text({
    id: "copywriter",
    title: "Copywriter",
    department: "marketing",
    mandate: "Write the brand's words: tagline, product descriptions, captions.",
    deliverables: ["copy.md", "captions.json"],
    model: "sonnet",
    budgetUsd: 1,
    turnBudgetUsd: 0.4,
    instructions:
      'Submit copy.md: a tagline, a 2-sentence hero line, a short description per product, and a call to action. Only if your ticket asks for video captions, also submit captions.json (a JSON array of exactly 3 on-screen captions, max 32 characters each).',
  }),
  text({
    id: "video_producer",
    title: "Video Producer",
    department: "marketing",
    mandate: "Turn product photos into short promo videos.",
    deliverables: ["promo.mp4"],
    builtinTools: ["Bash", "Read", "Write"],
    allowedTools: ["Bash(ffmpeg:*)", "Read", "Write"],
    model: "sonnet",
    budgetUsd: 1.2,
    turnBudgetUsd: 0.6,
  }),
  text({
    id: "social_media",
    title: "Social Media Manager",
    department: "marketing",
    mandate: "Plan launch posts for Instagram and other channels.",
    deliverables: ["social-posts.md"],
    instructions:
      'Submit social-posts.md: one "### Day · Format · Name" heading per post (e.g. "### Mon · Reel · The reveal"), a 1–2 sentence caption under it, then a "**Hashtags:**" line. 5 posts.',
  }),
  text({
    id: "designer",
    title: "Brand Designer",
    department: "marketing",
    mandate: "Define the visual identity: palette, typography and a simple SVG logo.",
    deliverables: ["brand.md"],
    instructions:
      'Submit brand.md: a "## Palette" list of 4–6 colours as "- **Name** `#RRGGBB`: what it\'s for", a "## Type" list with "- **Headlines:** Font" and "- **Body:** Font", and the logo as a small inline SVG in a ```svg code block.',
    model: "sonnet",
    budgetUsd: 0.8,
  }),
  text({
    id: "web_developer",
    title: "Web Developer",
    department: "engineering",
    mandate: "Build and ship the company's website.",
    deliverables: ["site/index.html"],
    builtinTools: ["Read", "Write", "Edit"],
    allowedTools: ["Read", "Write", "Edit"],
    model: "sonnet",
    effort: "low",
    budgetUsd: 1.5,
    turnBudgetUsd: 0.8,
  }),
  text({
    id: "editor",
    title: "Plan Editor",
    department: "exec",
    mandate: "Assemble the specialists' drafts into one clear, consistent business plan document.",
    deliverables: ["business-plan.md"],
    budgetUsd: 0.8,
    turnBudgetUsd: 0.4,
    instructions:
      "Your inputs are the specialists' drafted sections. Submit business-plan.md: a # title, a one-paragraph executive summary, then one ## section per draft rewritten into one consistent voice (keep every number, price and source from the drafts; never contradict them), a ## Risks section with 3 bullets, and ## Next 30 days with 5 numbered steps. 700–1400 words. Credit who drafted each section in one italic line under its heading.",
  }),
  text({
    id: "product_manager",
    title: "Product Manager",
    department: "engineering",
    mandate: "Turn the idea into a crisp product brief with scope and priorities.",
    deliverables: ["product-brief.md"],
  }),
  text({
    id: "ops_manager",
    title: "Operations Manager",
    department: "ops",
    mandate: "Plan suppliers, packaging, shipping and fulfilment.",
    deliverables: ["ops-plan.md"],
    instructions:
      "Do at most 2 web searches. Submit ops-plan.md with a Markdown table of shipping options (columns: Option, Courier, Cost per order, Delivery), a packaging cost list, and numbered fulfilment steps.",
    builtinTools: ["WebSearch"],
    allowedTools: ["WebSearch"],
  }),
  text({
    id: "support",
    title: "Customer Support Lead",
    department: "ops",
    mandate: "Write the FAQ and customer policies (shipping, returns, care instructions).",
    deliverables: ["faq.md"],
    instructions: 'Submit faq.md: 5 questions, each as a "### Question?" heading with a 1–2 sentence answer, then 2 short reply templates.',
  }),
  text({
    id: "legal",
    title: "Compliance Advisor",
    department: "ops",
    mandate: "Flag labelling, safety and basic legal requirements for the product.",
    deliverables: ["compliance.md"],
    instructions:
      'Do at most 2 web searches. Submit compliance.md as a checklist: "- [x]" for requirements the business already meets, "- [ ]" for ones still to do, then one line naming the biggest risk. Say this is not legal advice.',
    builtinTools: ["WebSearch"],
    allowedTools: ["WebSearch"],
  }),
];

export const ROLES_BY_ID: Record<string, RoleTemplate> = Object.fromEntries(
  ROLE_CATALOG.map((r) => [r.id, r]),
);

/** Template for roles the Orchestrator invents on the fly. */
export function customRole(id: string, title: string, department: DepartmentId, mandate: string): RoleTemplate {
  return text({ id, title, department, mandate, deliverables: [`${id}.md`] });
}

const FIRST_NAMES = [
  "Maya", "Leo", "Priya", "Sam", "Noor", "Arjun", "Iris", "Kenji", "Zara", "Omar",
  "Lena", "Ravi", "Tess", "Diego", "Asha", "Felix",
];

/** Deterministic, distinct first names per hire order. */
export function agentName(index: number): string {
  return FIRST_NAMES[index % FIRST_NAMES.length];
}

/** What the CEO can ask for on the new-session page, and which role delivers each. */
export interface DeliverableOption {
  id: string;
  label: string;
  description: string;
  roles: string[];
}

export const DELIVERABLES: DeliverableOption[] = [
  { id: "research", label: "Market research", description: "Competitors, price ranges and positioning", roles: ["market_analyst"] },
  { id: "pricing", label: "Pricing & unit economics", description: "Prices, margins and break-even", roles: ["cfo", "market_analyst"] },
  { id: "copy", label: "Brand & website copy", description: "Tagline, hero line, product descriptions", roles: ["copywriter"] },
  { id: "website", label: "Landing page website", description: "A one-page site using your photos", roles: ["web_developer", "copywriter"] },
  { id: "social", label: "Social media launch plan", description: "Launch-week posts and schedule", roles: ["social_media"] },
  { id: "brand", label: "Brand identity", description: "Voice, palette and visual direction", roles: ["designer"] },
  { id: "ops", label: "Operations & shipping plan", description: "Packaging, couriers, costs", roles: ["ops_manager"] },
  { id: "support", label: "Customer support playbook", description: "FAQs and reply templates", roles: ["support"] },
  { id: "legal", label: "Legal & compliance checklist", description: "Labelling, safety and basic legal needs", roles: ["legal"] },
  { id: "plan_doc", label: "Business plan document", description: "One written plan: specialists draft sections, an editor assembles them", roles: ["market_analyst", "cfo", "editor"] },
  { id: "onboarding", label: "Team onboarding", description: "Role cards and working agreements", roles: ["hr"] },
  { id: "video", label: "Promo video", description: "A short video from your photos (uses more credits)", roles: ["video_producer", "copywriter"] },
];

export const DELIVERABLES_BY_ID: Record<string, DeliverableOption> = Object.fromEntries(DELIVERABLES.map((d) => [d.id, d]));

/** Words in a brief that point at a deliverable. Used to suggest ticks on the New session page. */
const DELIVERABLE_HINTS: Record<string, RegExp> = {
  research: /\b(compet\w*|market research|rivals?|who else)\b/i,
  pricing: /\b(price|pricing|margin|profit|makes? me money|cost(s|ing)?)\b/i,
  copy: /\b(copy|tagline|slogan|product descriptions?|words)\b/i,
  website: /\b(website|web ?site|landing page|online store|shop online|sell(ing)? online)\b/i,
  social: /\b(instagram|tiktok|social|pinterest|facebook|posts?)\b/i,
  brand: /\b(brand|logo|look the part|visual identity|palette)\b/i,
  ops: /\b(ship(ping)?|deliver(y|ies)?|packag\w*|courier|fulfil\w*)\b/i,
  support: /\b(faq|customer (support|service)|returns?|refunds?)\b/i,
  legal: /\b(labels?|law|legal|complian\w*|safety|regulat\w*|licen[cs]e)\b/i,
  onboarding: /\b(onboard\w*|hiring|my team)\b/i,
  plan_doc: /\b(business plan|written plan|plan document|investor|loan application|grant application|proposal document)\b/i,
  video: /\b(video|reel|promo clip)\b/i,
};

export function hintedDeliverables(text: string): string[] {
  return DELIVERABLES.filter((d) => DELIVERABLE_HINTS[d.id]?.test(text)).map((d) => d.id);
}
