# Corp City: design system (as built)

Recorded from the shipped code in `apps/web/src` (tokens: `apps/web/src/theme/tokens.css`, 3D: `apps/web/src/floor3d/`). The world is **Ink & Rouge**: a clay-model studio on warm paper, with plum-ink type, and the company shown as a matte clay architectural model of the org chart. Colour is rationed so state reads from across a room. Dark mode is the same studio after hours.

## Palette

| Token | Light | Dark | Job |
|---|---|---|---|
| `--bg` / `--bg-2` | `#f7f3ef` / `#efe8e2` | `#131015` / `#201b23` | Page ground / hover and inset areas |
| `--panel` | `#fffdfb` | `#1b171e` | Cards, sidebar, status bar, sheets (with `--shadow-1..3`) |
| `--sunk` | `#faf6f2` | `#17131a` | Side columns, tile stages, table headers |
| `--line` / `--line-2` | `#e9e1da` / `#d9cec5` | `#2c2631` / `#3d3643` | Hairlines / field borders and dividers |
| `--text` / `--muted` / `--faint` | `#1b1419` / `#5b4f58` / `#716570` | `#f5eef2` / `#bfb4bd` / `#998e98` | Text ramp (AA on `--bg` and `--panel`) |
| `--accent` (+ `-soft`, `-hover`, `-ink`) | `#d1185a` | `#ff4f8b` (dark ink on it) | **Rouge = you can act here**: primary buttons, links, current page, current phase, selection, focus ring, reporting lines in 3D, the CEO figure |
| `--live` (+ `-ink`, `-soft`) | `#ff9100` | `#ffae3d` | **Saffron = an agent turn is running right now**: status discs, glowing laptops, "N working now", live activity text |
| `--done` (+ `-ink`, `-soft`) | `#0e9f78` | `#2fd3a0` | **Jade** = approved / delivered / phase complete |
| `--warn`, `--err` | `#a15c07`, `#c42b2b` | `#eaae55`, `#ff7272` | Changes requested / redo asked; errors |
| `--ink-band` | `#1b1419` | `#0c0a0d` | The one inverted surface: the copy poster on Deliverables |
| `--dept-*` | exec `#a8742a`, marketing `#d6457a`, engineering `#2878c8`, finance `#4f9a2e`, research `#7a4fe0`, people `#b4469c`, ops `#5d7189` | brighter twins | Small department marks only: role-card dots, pedestal bands, figure bodies, deliverable glyphs, chart bars |

Rules: rouge, saffron and jade each mean one thing. Department hues never fill large areas. No gradients on text, no coloured side borders.

**Theme:** `lib/theme.ts` resolves light / dark / system onto `<html data-theme>`; an inline script in `index.html` sets it before first paint. The toggle (`ui/ThemeToggle.tsx`) cycles light → dark → system and sits in every header. Colours cross-fade only during a switch (`.theme-switching`). WebGL can't read CSS variables, so `Floor3D.tsx` and `lib/dept.ts` carry a matching palette per theme.

## Type

- **Barlow** 400–700 for everything you read: 15px body, page titles 32–34px/700 with tight tracking (`-0.02em`), landing headline up to 76px with `line-height: 1.08`.
- **Barlow Condensed** 500/600 for small labels (`.label`: tier names on the Team page, "Live updates" counts).
- **JetBrains Mono** with tabular figures (`.num`) for money, timestamps, ticket keys and counts. Never decorative.
- All ship through `@fontsource`, so nothing loads from a CDN.

## Layout

- **Public pages** (landing, log in, sessions, new session): centred column up to 1184px, white cards on `--bg`, a fixed bottom action bar on New session.
- **Session shell**: 232px white sidebar (icons only below 1100px) + sticky status bar (phase steps, live count, cost, Pause, bell) + page. Every activity is its own route (see [docs/07-frontend.md](docs/07-frontend.md)).
- Pages with a conversation use a split: content left, a 380px `--sunk` column right (Team → Chief of Staff thread, Floor → Live updates, Chief of Staff → Milestones).
- Spacing steps 4/8/12/16/24/32/48; card radius 14px, buttons 10px, pills full.

## The 3D floor

- **Model:** the org chart as stepped terraces. Rank sets height and depth: You at the back on the tallest pedestal, the Chief of Staff in front of you, then leads, then staff at the front. Managers are centred over their reports (tidy tree).
- **Materials:** matte clay (`#ece7df`, roughness 0.95) rounded pedestals, a white desk and laptop on each, a capsule figure in the department colour (CEO in rouge). Ground is an unlit `--bg` plane with a faint 1m grid and contact shadows. `flat` tone mapping so the palette renders exactly.
- **Lines:** thin rouge quadratic curves from each report up to their manager.
- **State:** saffron disc + glowing laptop screen + slow bob = working now; jade disc = all their tickets done; clay disc = idle/waiting; rouge ring = selected.
- **Updates:** a white bubble (max 3 lines, 18s) above the agent, a pulse ring on the pedestal and a dot travelling up their reporting line. The Chief of Staff's milestones don't bubble (they'd cover your plate).
- **Nameplates:** white DOM pills (`drei/Html`): status dot, name, title, and the live activity in `--live-ink` while working or on hover.
- **Motion:** camera auto-fits the org; orbit within limits. Landing uses a slow sway. `prefers-reduced-motion` freezes bob, pulses and travelling dots.

## Components

- Buttons: `.btn` (panel, line border), `.btn-primary` (rouge fill, `--accent-ink`), `.btn-ghost`, `.btn-sm` / `.btn-lg`, `.btn-danger`. Focus ring is rouge.
- Fields (`.field`): panel, `--line-2` border, rouge border + soft ring on focus.
- Cards (`.card`): white, 1px `--line`, `--shadow-1`; raised overlays use `--shadow-3`.
- Pills (`.pill`, `.pill-accent|live|done|warn|err`): status and counts.
- **Update card**: avatar, name · title, time · ticket key · "in progress", the one-line summary, up to 4 recent steps, artifact chips, then **Looks good** / **Ask for changes** or the response pill.
- Avatars are drawn in code (`ui/Avatar.tsx`), seeded per agent; shirt in department colour, the Chief of Staff wears a headset.
- Toasts: bottom-right white cards with a link button; skipped when the current page already shows the same thing.

## Deliverables, drawn

`ui/visuals/` parses each deliverable's real file and draws it (`parse.ts` + `Visuals.tsx`). Detection is by content first, so live agents' files get the same picture:

| Content | Drawing | Motion |
|---|---|---|
| Table with a price column (research) | Bars per comparable, the stated going-rate band dashed in rouge, in-range bars in rouge | Bars grow, band fades in |
| CSV with cost + price (pricing.csv) | Per product: cost segment + jade margin segment, margin % | Cost then margin fill |
| "break-even … N units" (pricing.md) | The number, plus N small jars that light up | Jars fill one by one |
| `**Tagline:**` (copy.md) | Ink-band poster: tagline, rouge swash, hero line, CTA pill | Typewriter, swash draws |
| Hex codes / ```svg (brand.md) | Paint-chip strips, logo, type samples | Chips rise; hovered chip widens |
| `### Day · Format · Name` (social) | Fanned post cards (tile), card grid (viewer) | Fan spreads on hover |
| `- [x]` / `- [ ]` (compliance) | "N of M covered" segments + checklist | Segments and ticks draw in sequence |
| `### Question?` (faq) | Chat bubbles | Pop in turn |
| Table with a cost column (ops) | Cost-per-order bars | Bars grow |
| Site | Browser-chrome thumbnail of the live page | Scrolls on hover |

Tiles live on **Deliverables** (`/work`): a ribbon of every ticket (jade = delivered, saffron pulse = being made now), then a grid of tiles; tickets with nothing submitted yet show a dashed ghost tile with a saffron sweep while in progress. The **Deliverable** viewer shows the same drawing at full size above the text. `prefers-reduced-motion` freezes all of it.

## Not canonized

- The landing page's sample team is illustration (clearly labelled "Sample team for a candle shop"), not product data.
