// Content used by the mock provider. Candle-flavoured when the pitch is about candles,
// otherwise generic, so mock runs still look sensible for any business.

export interface Product {
  name: string;
  scent: string;
  unitCost: number;
  price: number;
}

export function isCandle(pitch: string) {
  return /candle|wax|wick|soy/i.test(pitch);
}

export function companyNameFor(pitch: string) {
  if (isCandle(pitch)) return "Wick & Wonder";
  const m = /\b(?:called|named)\s+([A-Z][\w&' ]{2,30})/.exec(pitch);
  return m ? m[1].trim() : "Northstar Studio";
}

export const CANDLE_PRODUCTS: Product[] = [
  { name: "Cedar Hearth", scent: "cedarwood, smoked vanilla", unitCost: 6.8, price: 24 },
  { name: "Vanilla Chai", scent: "black tea, cardamom, vanilla bean", unitCost: 6.4, price: 22 },
  { name: "Sea Salt Morning", scent: "sea salt, driftwood, sage", unitCost: 6.6, price: 22 },
  { name: "Gift Trio", scent: "all three, in a kraft gift box", unitCost: 19.5, price: 58 },
];

export function charterMd(company: string, pitch: string) {
  const candle = isCandle(pitch);
  return `# ${company}: company charter

**Mission:** ${candle ? "Make small-batch soy candles that feel like a thoughtful gift, every time." : "Turn the founder's idea into a business customers love."}

**Customer:** ${candle ? "People buying meaningful gifts (birthdays, housewarmings, thank-yous), ages 22–45, who value handmade over mass-produced." : "Early adopters who feel the problem the founder described."}

**Brand voice:** warm, honest, a little poetic. Short sentences. No hype.

## Launch-week goals
1. Know the market: 4–6 comparable products with real prices.
2. Price for profit: a price list with at least a 60% gross margin.
3. Be findable: brand copy and a live landing page that shows the products.
`;
}

export function researchMd(pitch: string) {
  if (!isCandle(pitch)) {
    return `# Market research\n\n| Comparable | Price | Source |\n|---|---|---|\n| Competitor A | $29 | example.com |\n| Competitor B | $35 | example.org |\n\n**Takeaways**\n1. Mid-market pricing is open.\n2. Customers value craft and story.\n3. Bundles lift order value.\n`;
  }
  return `# Market research: handmade soy candles

| Comparable | Size | Price | Source |
|---|---|---|---|
| Boy Smells (designer) | 8.5 oz | $36 | boysmells.com |
| Brooklyn Candle Studio | 8 oz | $32 | brooklyncandlestudio.com |
| P.F. Candle Co. | 7.2 oz | $24 | pfcandleco.com |
| Etsy small-batch soy (median of 20 listings) | 8 oz | $21 | etsy.com |
| Target "Threshold" soy blend (mass market) | 9 oz | $12 | target.com |

**Typical range for handmade 8 oz soy:** $20–$28. Gift sets of 3 sell for $55–$70.

**Takeaways for us**
1. Sit at **$22–24**: above Etsy median, below designer brands. The handmade story justifies it.
2. **Gifting is the wedge.** Top Etsy listings lead with "gift" in the title and photos with packaging.
3. A **3-candle gift trio** is the obvious bundle; competitors price it at ~2.6× a single candle.
`;
}

export function copyMd(company: string, revision: number, feedback?: string) {
  const gifting = revision > 0 || /gift/i.test(feedback ?? "");
  const tagline = gifting ? "The gift they'll light again and again." : "Small batches. Big comfort.";
  const hero = gifting
    ? "Hand-poured soy candles made for the people you love. Wrapped, scented and ready to give."
    : "Hand-poured soy candles in scents that make a room feel like home.";
  return `# ${company}: launch copy (v${revision + 1})

**Tagline:** ${tagline}

**Hero:** ${hero}

## Products
- **Cedar Hearth.** Cedarwood and smoked vanilla, like a cabin evening in a jar.
- **Vanilla Chai.** Black tea, cardamom and vanilla bean. Cozy, never sweet.
- **Sea Salt Morning.** Sea salt, driftwood and sage, for fresh-start days.
- **Gift Trio.** All three in a kraft gift box with a handwritten note.

**Call to action:** ${gifting ? "Send a little warmth." : "Light one tonight."}
`;
}

export function captionsJson(revision: number) {
  return JSON.stringify(
    revision > 0
      ? ["Hand-poured, gift-ready", "Cedar · Vanilla Chai · Sea Salt", "Send a little warmth"]
      : ["Hand-poured in small batches", "Cedar · Vanilla Chai · Sea Salt", "Light one tonight"],
    null,
    2,
  );
}

export function pricingCsv(products = CANDLE_PRODUCTS) {
  const rows = products.map((p) => `${p.name},${p.unitCost.toFixed(2)},${p.price.toFixed(2)},${Math.round((1 - p.unitCost / p.price) * 100)}`);
  return ["item,unit_cost,price,margin_pct", ...rows].join("\n") + "\n";
}

export function pricingMd(products = CANDLE_PRODUCTS) {
  return `# Pricing & unit economics

| Item | Unit cost | Price | Margin |
|---|---|---|---|
${products.map((p) => `| ${p.name} | $${p.unitCost.toFixed(2)} | $${p.price} | ${Math.round((1 - p.unitCost / p.price) * 100)}% |`).join("\n")}

**Rationale.** Research puts handmade 8 oz soy candles at $20–28. We price singles at $22–24, above the Etsy median because the brand and gifting story justify it, but well below designer brands. The Gift Trio at $58 is a ~12% saving versus three singles, which is the nudge that lifts order value.

**Break-even.** Fixed launch costs (moulds, labels, first wax order) ≈ $240. At ~$16 contribution per single, break-even is **15 candles**.
`;
}

export function teamMd(team: { name: string; title: string; reportsTo: string }[]) {
  return `# Team onboarding

${team.map((t) => `### ${t.name}, ${t.title}\nReports to ${t.reportsTo}. Mission: deliver their launch ticket on time and to the acceptance criteria.`).join("\n\n")}

## How we work
- [x] Tickets, not chatter: every hand-off is a ticket with acceptance criteria.
- [x] Nothing is done until it's submitted and reviewed.
- [x] Ask early, then make your best call.
`;
}

export function genericDoc(title: string, roleTitle: string) {
  return `# ${title}\n\nPrepared by the ${roleTitle}.\n\n- Key point one, tailored to the launch.\n- Key point two, with a concrete next step.\n- Key point three, with a risk to watch.\n`;
}

export function reportMd(company: string, artifacts: { title: string; path: string; summary: string }[], costLines: string[], total: number) {
  return `# ${company}: launch report

**Status:** ready to launch. Every deliverable below was produced by the team and reviewed.

## What we produced
${artifacts.map((a) => `- **${a.title}** (\`${a.path}\`): ${a.summary}`).join("\n")}

## Key numbers
- Singles at **$22–24**, Gift Trio at **$58**, margin **~70%**.
- Break-even at **15 candles**.

## Cost by department
${costLines.join("\n")}
- **Total: $${total.toFixed(3)}**

## Suggested next tickets
${nextTickets(artifacts.map((a) => a.path)).map((t, i) => `${i + 1}. ${t}`).join("\n")}
`;
}

function nextTickets(paths: string[]) {
  const has = (f: string) => paths.some((p) => p.endsWith(f));
  const all = [
    !has("social-posts.md") && "Social launch posts for Instagram (Social Media Manager).",
    !has("ops-plan.md") && "Shipping and packaging plan (Operations Manager).",
    !has("faq.md") && "Customer FAQ and care instructions (Support).",
    !has("compliance.md") && "Labelling and fire-safety checklist (Compliance Advisor).",
    has("compliance.md") && "Redesign the base label with the ASTM fire-safety warning (Brand Designer).",
    "Photograph the Gift Trio unboxing for the Thursday Reel.",
    "Set up a simple order inbox and the day-7 review email.",
  ].filter(Boolean) as string[];
  return all.slice(0, 3);
}

export function siteHtml(o: {
  company: string;
  tagline: string;
  hero: string;
  cta: string;
  products: Product[];
  photos: string[];
  hasVideo: boolean;
}) {
  const photo = (i: number) => (o.photos.length ? `../${o.photos[i % o.photos.length]}` : "");
  const card = (p: Product, i: number) => `
      <article class="card">
        <div class="ph" style="${photo(i) ? `background-image:url('${photo(i)}')` : ""}"></div>
        <h3>${p.name}</h3><p>${p.scent}</p><span class="price">$${p.price}</span>
      </article>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${o.company}</title>
<style>
  :root{--ink:#2b211c;--muted:#7a6a60;--cream:#fbf6ef;--wax:#f1e6d6;--amber:#c98a3d}
  *{box-sizing:border-box}body{margin:0;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--cream)}
  header{display:flex;justify-content:space-between;align-items:center;padding:20px 6vw}
  .logo{font-family:Georgia,serif;font-size:22px;letter-spacing:.5px}
  .hero{display:grid;grid-template-columns:1.1fr 1fr;gap:5vw;align-items:center;padding:4vw 6vw 6vw}
  .hero h1{font-family:Georgia,serif;font-weight:400;font-size:clamp(34px,5vw,62px);line-height:1.05;margin:0 0 18px}
  .hero p{color:var(--muted);font-size:18px;line-height:1.6;max-width:30em}
  .btn{display:inline-block;margin-top:22px;background:var(--ink);color:var(--cream);padding:14px 26px;border-radius:999px;text-decoration:none}
  .media{aspect-ratio:4/5;border-radius:28px;background:var(--wax) center/cover;box-shadow:0 30px 60px -30px rgba(43,33,28,.45);overflow:hidden}
  .media video{width:100%;height:100%;object-fit:cover}
  section{padding:4vw 6vw}h2{font-family:Georgia,serif;font-weight:400;font-size:34px;margin:0 0 24px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:22px}
  .card{background:#fff;border-radius:20px;padding:14px 14px 20px;box-shadow:0 10px 30px -20px rgba(43,33,28,.35)}
  .card .ph{aspect-ratio:1;border-radius:14px;background:var(--wax) center/cover;margin-bottom:14px}
  .card h3{margin:0 0 4px;font-size:18px}.card p{margin:0 0 10px;color:var(--muted);font-size:14px}.price{font-weight:600;color:var(--amber)}
  .story{display:grid;grid-template-columns:1fr 1fr;gap:5vw;align-items:center;background:var(--wax)}
  footer{padding:40px 6vw;color:var(--muted);font-size:14px}
  @media (max-width:760px){.hero,.story{grid-template-columns:1fr}}
</style></head>
<body>
  <header><div class="logo">${o.company}</div><a href="#shop">Shop</a></header>
  <div class="hero">
    <div><h1>${o.tagline}</h1><p>${o.hero}</p><a class="btn" href="mailto:hello@example.com">${o.cta}</a></div>
    <div class="media" style="${!o.hasVideo && photo(0) ? `background-image:url('${photo(0)}')` : ""}">${o.hasVideo ? `<video src="../artifacts/promo.mp4" autoplay muted loop playsinline></video>` : ""}</div>
  </div>
  <section id="shop"><h2>The collection</h2><div class="grid">${o.products.map(card).join("")}
  </div></section>
  <section class="story"><div class="media" style="aspect-ratio:4/3;${photo(1) ? `background-image:url('${photo(1)}')` : ""}"></div>
    <div><h2>Poured by hand, at home</h2><p>Every candle is poured in small batches with natural soy wax and cotton wicks, then cured for two weeks so the scent fills the room.</p></div></section>
  <footer>© ${new Date().getFullYear()} ${o.company} · Made with care</footer>
</body></html>`;
}

// ───────────────────────────── the rest of the launch kit
// Written in shapes the deliverables page can draw: hex codes for palettes, "- [x]" checklists,
// "### " headed posts and questions, and Markdown tables with a cost column.

export function brandMd(company: string, pitch: string) {
  const candle = isCandle(pitch);
  return `# ${company}: brand identity

**Voice:** warm · honest · a little poetic. Short sentences, no hype, always gift-first.

## Palette
- **Poured Wax** \`#F3E9DC\`: backgrounds, packaging base
- **Ember** \`#C2571A\`: calls to action, price tags
- **Smoked Plum** \`#4A2C3A\`: headlines and the wordmark
- **Sage Leaf** \`#8BA888\`: accents, "natural" cues
- **Soot** \`#1F1A17\`: body text

## Type
- **Headlines:** Fraunces, a soft old-style serif that feels handmade
- **Body:** Inter, clean and easy to read at small sizes

## Logo
A single flame inside a rounded jar, drawn in one line.

\`\`\`svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="14" y="22" width="36" height="34" rx="9" fill="none" stroke="#4A2C3A" stroke-width="3.5"/><path d="M32 8c5 7 7 10 7 14a7 7 0 0 1-14 0c0-4 2-7 7-14z" fill="#C2571A"/><line x1="32" y1="22" x2="32" y2="30" stroke="#4A2C3A" stroke-width="3" stroke-linecap="round"/></svg>
\`\`\`

## Do / don't
- Do photograph ${candle ? "candles" : "products"} in warm, low light with real hands and gift wrap.
- Don't use stock "spa" imagery or more than two colours per layout.
`;
}

export function socialMd(company: string) {
  return `# ${company}: launch-week social plan

Channel focus: **Instagram** (Reels + carousel), cross-posted to **Pinterest**. Post at 7:30 pm, when gift browsers scroll.

### Mon · Reel · The reveal
Three jars, one match, lights down. "Small batches, poured by hand. Meet ${company}."
**Hashtags:** #handmadecandles #soycandle #smallbatch

### Tue · Carousel · Meet the scents
Cedar Hearth, Vanilla Chai, Sea Salt Morning: one slide each, with the mood it sets.
**Hashtags:** #candlelover #cozyhome #giftideas

### Wed · Story · Behind the pour
A 15-second time-lapse of a pour and the two-week cure. Poll: "Which scent first?"
**Hashtags:** #behindthescenes #makersgonnamake

### Thu · Reel · The Gift Trio
Unboxing the kraft gift box with the handwritten note. Price in the caption: $58.
**Hashtags:** #giftforher #housewarminggift #giftset

### Fri · Post · Launch giveaway
Tag a friend who deserves a little warmth. One Gift Trio, winner picked Sunday.
**Hashtags:** #giveaway #shopsmall #supportlocal
`;
}

export function opsMd(company: string) {
  return `# ${company}: shipping & packaging plan

## Shipping options (per order, one candle)
| Option | Courier | Cost per order | Delivery |
|---|---|---|---|
| Economy | USPS Ground Advantage | $5.40 | 3–5 days |
| Standard | UPS Ground | $7.90 | 2–4 days |
| Express | USPS Priority Mail | $9.85 | 1–3 days |
| Local pickup | Porch pickup | $0.00 | Same day |

**Recommendation:** default to Economy, offer free shipping over $50 so the Gift Trio ships free (the margin covers it).

## Packaging (per candle)
- Recycled kraft mailer with honeycomb paper wrap: $1.10
- Tissue, sticker seal and handwritten note card: $0.45
- Gift box for the Trio only: $2.20

## Fulfilment steps
1. Order lands; print the label the same evening.
2. Wrap in honeycomb paper, seal, add the note.
3. Drop at the post office by 10 am; send tracking automatically.
4. Day-7 follow-up email asking for a photo review.
`;
}

export function complianceMd(company: string) {
  return `# ${company}: labelling & safety checklist

Covered by what we already make or plan:
- [x] Brand name and contact address on every label
- [x] Net weight in both oz and grams (8 oz / 227 g)
- [x] Wax type stated (100% soy wax, cotton wick)
- [x] Burn instructions: trim wick to ¼", first burn 2–3 hours
- [ ] ASTM F2058 fire-safety warning text on the base label
- [ ] CLP pictogram and allergen list per fragrance (needed before selling to the EU or UK)
- [ ] Product liability insurance for a home business (about $25/month)
- [ ] Check local rules for a home-based business licence

**Biggest risk:** the fire-safety warning. Add it before the first sale; it costs nothing but a label redesign.
`;
}

export function faqMd(company: string) {
  return `# ${company}: customer support playbook

### How long does a candle burn?
About 45–50 hours for the 8 oz jar, if you trim the wick to ¼" before each light.

### Why is my candle tunnelling?
The first burn was too short. Let it melt edge to edge (2–3 hours) and it will even out.

### Do you ship gifts directly to someone?
Yes. Add their address at checkout and tick "This is a gift": we leave out the receipt and add your note.

### What if it arrives broken?
Send a photo within 7 days and we'll ship a replacement the same week, no return needed.

### Are your candles vegan and clean-burning?
Yes: 100% soy wax, cotton wicks and phthalate-free fragrance oils.

## Reply templates
- **Late order:** "So sorry it's running late. Here's your tracking: {link}. If it isn't with you by {date}, we'll send another."
- **Thank-you review ask:** "We hope it's making the room feel like home. Would you share a photo?"
`;
}
