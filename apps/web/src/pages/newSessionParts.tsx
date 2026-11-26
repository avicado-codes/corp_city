// The two things that make New session feel alive: example businesses you can start from, and a
// live preview of the team your Chief of Staff is likely to hire, built from what you've ticked.
import { AnimatePresence, motion } from "framer-motion";
import { Croissant, Flame, Flower2, Plus, Smartphone, type LucideIcon } from "lucide-react";
import { DELIVERABLES_BY_ID, DEPARTMENTS, ROLES_BY_ID, type DepartmentId } from "@corp/shared";
import { Avatar } from "../ui/Avatar";

// ───────────────────────────── examples

export interface Example {
  id: string;
  name: string;
  line: string;
  Icon: LucideIcon;
  title: string;
  pitch: string;
  picks: string[];
  /** Demo agents have hand-written content for this business. */
  fullDemo?: boolean;
}

export const EXAMPLES: Example[] = [
  {
    id: "candles",
    name: "Candle shop",
    line: "Hand-poured soy candles, sold as gifts",
    Icon: Flame,
    title: "Handmade candle shop",
    pitch:
      "I make small-batch soy candles by hand at home: cedar, vanilla-chai and sea salt. I want to start selling online, mostly as gifts. I need a website, a price that actually makes me money, and a brand that looks the part. I'd like a launch plan for Instagram, a way to ship safely, and to know what the law says my labels need.",
    picks: ["research", "pricing", "copy", "website", "brand", "social", "ops", "legal"],
    fullDemo: true,
  },
  {
    id: "bakery",
    name: "Micro-bakery",
    line: "Sourdough for cafés and the Saturday market",
    Icon: Croissant,
    title: "Sourdough micro-bakery",
    pitch:
      "I bake sourdough and pastries in a small home kitchen and want to sell to local cafés and at the Saturday market. I need a wholesale price list that covers my flour and my time, a simple website where cafés can order, and a plan for delivering fresh every morning.",
    picks: ["research", "pricing", "website", "ops"],
  },
  {
    id: "yoga",
    name: "Yoga studio",
    line: "Twelve mats above a bookshop",
    Icon: Flower2,
    title: "Neighbourhood yoga studio",
    pitch:
      "I'm opening a small yoga studio above a bookshop, with room for twelve mats. I need class-pack pricing that fills the room, a calm brand, an Instagram plan for the opening month, and a FAQ for nervous first-timers.",
    picks: ["research", "pricing", "brand", "social", "support"],
  },
  {
    id: "app",
    name: "Budgeting app",
    line: "For freelancers with lumpy income",
    Icon: Smartphone,
    title: "Freelancer budgeting app",
    pitch:
      "I'm building a budgeting app for freelancers with irregular income. Before the beta I need to know the competitors and what they charge, a landing page with a waitlist, launch copy, and a check on which data-privacy rules apply to me.",
    picks: ["research", "pricing", "copy", "website", "legal"],
  },
];

export function ExampleGallery({ active, onPick, demo }: { active: string | null; onPick: (e: Example) => void; demo: boolean }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div role="group" aria-label="Start from an example" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
        {EXAMPLES.map((e) => {
          const on = active === e.id;
          return (
            <button key={e.id} type="button" className={`example${on ? " on" : ""}`} aria-pressed={on} onClick={() => onPick(e)}>
              <span className="example-icon">
                <e.Icon size={18} strokeWidth={2} />
              </span>
              <span style={{ fontWeight: 650, fontSize: 14 }}>{e.name}</span>
              <span style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.3 }}>{e.line}</span>
              <span className="num" style={{ fontSize: 11.5, color: on ? "var(--accent)" : "var(--faint)", marginTop: "auto" }}>{e.picks.length} deliverables</span>
            </button>
          );
        })}
      </div>
      {demo && (
        <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 8 }}>
          Demo agents have written content for the candle shop only; other businesses get placeholder work. Real agents handle any business.
        </p>
      )}
    </div>
  );
}

// ───────────────────────────── likely team

const DEPT_ORDER: DepartmentId[] = ["research", "finance", "marketing", "engineering", "ops", "people", "exec"];

interface Likely {
  roleId: string;
  title: string;
  dept: DepartmentId;
  why: string[];
  /** Beyond the hire cap: the Chief of Staff would leave this one out. */
  cut?: boolean;
}

/** Mirrors how the Chief of Staff staffs ticked deliverables: one owner per role, a Marketing Lead
 *  once there are three marketing roles. The real proposal comes from the agent. */
export function likelyTeam(picks: string[], cap = Infinity): Likely[] {
  const map = new Map<string, Likely>();
  for (const id of picks) {
    const d = DELIVERABLES_BY_ID[id];
    if (!d) continue;
    for (const roleId of d.roles) {
      const r = ROLES_BY_ID[roleId];
      if (!r) continue;
      const cur = map.get(roleId) ?? { roleId, title: r.title, dept: r.department, why: [] };
      cur.why.push(d.label);
      map.set(roleId, cur);
    }
  }
  const list = [...map.values()];
  if (list.filter((r) => r.dept === "marketing").length >= 3 && !map.has("marketing_lead")) {
    list.push({ roleId: "marketing_lead", title: "Marketing Lead", dept: "marketing", why: ["Leads the marketing roles"] });
  }
  // Same order the runtime fills seats in (ticked order, lead last), so "over the cap" marks the
  // roles that would really be left out. Then group by department for display.
  list.forEach((r, i) => (r.cut = i >= cap));
  return list.sort((a, b) => DEPT_ORDER.indexOf(a.dept) - DEPT_ORDER.indexOf(b.dept));
}

const spring = { type: "spring", stiffness: 420, damping: 30 } as const;

export function TeamPreview({
  picks,
  hinted,
  cap,
  demo,
  budgetUsd,
  onPick,
  local = false,
}: {
  picks: string[];
  hinted: string[];
  cap: number;
  demo: boolean;
  local?: boolean;
  budgetUsd: number;
  onPick: (id: string) => void;
}) {
  const team = likelyTeam(picks, cap);
  const over = team.filter((r) => r.cut).length;
  const hires = team.length - over;
  const depts = DEPT_ORDER.map((d) => ({ d, n: team.filter((r) => r.dept === d && !r.cut).length })).filter((x) => x.n);
  const spotted = hinted.filter((id) => !picks.includes(id));
  return (
    <aside className="team-preview" aria-label="Your likely team" aria-live="polite">
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        <h2 style={{ fontSize: 17, fontWeight: 700, flex: 1 }}>Your likely team</h2>
        <motion.span key={hires} initial={{ scale: 1.5, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }} transition={spring} className="num" style={{ fontSize: 26, fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1 }}>
          {hires}
        </motion.span>
        <span style={{ fontSize: 13, color: "var(--muted)" }}>{hires === 1 ? "hire" : "hires"}</span>
      </div>
      <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>Ava, your Chief of Staff, makes the final call after reading your brief.</p>

      {/* the chain of command above the team */}
      <div className="chain">
        <div className="chain-node">
          <span className="you-badge">You</span>
          <span><b>You</b> · CEO</span>
        </div>
        <span className="chain-line" />
        <div className="chain-node">
          <Avatar seed="agt_orchestratorAva" color="var(--dept-exec)" size={28} headset />
          <span><b>Ava</b> · Chief of Staff</span>
        </div>
        <span className="chain-line" />
      </div>

      {team.length === 0 ? (
        <div className="team-empty">
          <div style={{ display: "flex", justifyContent: "center", gap: 6, marginBottom: 8 }} aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} className="ghost-avatar" style={{ animationDelay: `${i * 0.25}s` }} />
            ))}
          </div>
          Tick what you need, or pick an example, and the roles appear here.
        </div>
      ) : (
        <ul className="team-grid-mini">
          <AnimatePresence mode="popLayout" initial={false}>
            {team.map((r) => {
              const cut = !!r.cut;
              return (
                <motion.li
                  key={r.roleId}
                  layout
                  initial={{ opacity: 0, scale: 0.6, y: 10 }}
                  animate={{ opacity: cut ? 0.45 : 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.18 } }}
                  transition={spring}
                  className="role-mini"
                  title={`${r.title}: ${r.why.join(", ")}`}
                >
                  <Avatar seed={r.roleId} color={`var(--dept-${r.dept})`} size={24} />
                  <span style={{ fontSize: 13, fontWeight: 650, whiteSpace: "nowrap", flex: "none" }}>{r.title}</span>
                  <span style={{ fontSize: 12, color: cut ? "var(--warn)" : "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, flex: 1, textAlign: "right" }}>
                    {cut ? "over the cap" : `${r.why[0]}${r.why.length > 1 ? ` +${r.why.length - 1}` : ""}`}
                  </span>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      {depts.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: "flex", height: 8, borderRadius: 99, overflow: "hidden", gap: 2 }} aria-hidden="true">
            {depts.map(({ d, n }) => (
              <motion.span key={d} layout transition={spring} style={{ flexGrow: n, background: `var(--dept-${d})` }} />
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 7, fontSize: 12, color: "var(--muted)" }}>
            {depts.map(({ d, n }) => (
              <span key={d} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 7, height: 7, borderRadius: 9, background: `var(--dept-${d})` }} /> {DEPARTMENTS[d].name} <span className="num">{n}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {over > 0 && (
        <p style={{ fontSize: 12.5, color: "var(--warn)", marginTop: 12 }}>
          {demo ? "Demo" : local ? "Headless Claude" : "Live"} sessions hire up to {cap}, so {over === 1 ? "one role is" : `${over} roles are`} likely left out. Untick a few to choose yourself.
        </p>
      )}

      <AnimatePresence initial={false}>
        {spotted.length > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} style={{ overflow: "hidden" }}>
            <p className="label" style={{ marginTop: 16 }}>Spotted in your brief</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 7 }}>
              {spotted.map((id) => (
                <motion.button key={id} layout type="button" className="spot-chip" onClick={() => onPick(id)} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={spring}>
                  <Plus size={13} strokeWidth={2.6} /> {DELIVERABLES_BY_ID[id]?.label}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="preview-foot">
        {demo ? (
          <span>Free demo agents · costs shown are <b>simulated</b></span>
        ) : local ? (
          <span>Headless Claude on this computer · its own Claude login</span>
        ) : (
          <span>
            Billed to your key · capped at <b className="num">${budgetUsd.toFixed(2)}</b> for the session
          </span>
        )}
      </div>
    </aside>
  );
}
