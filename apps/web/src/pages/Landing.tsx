import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Brain, KeyRound, MessageSquareText, RotateCcw, ThumbsUp, UserCheck } from "lucide-react";
import { Brand } from "../ui/Brand";
import { ThemeToggle } from "../ui/ThemeToggle";
import { useUser } from "../lib/user";
import type { FloorNode } from "../floor3d/model";

const Floor3D = lazy(() => import("../floor3d/Floor3D"));

/** An illustrative team for the hero. Labelled as a sample; nothing here claims to be live. */
const SAMPLE: { id: string; name: string; title: string; dept: FloorNode["dept"]; parentId: string | null; says: string }[] = [
  { id: "ceo", name: "You", title: "CEO", dept: "ceo", parentId: null, says: "" },
  { id: "ava", name: "Ava", title: "Chief of Staff", dept: "exec", parentId: "ceo", says: "Research is in, so pricing can start." },
  { id: "maya", name: "Maya", title: "Market Analyst", dept: "research", parentId: "ava", says: "Compared 5 handmade soy candles: $20–28 is the going range." },
  { id: "leo", name: "Leo", title: "CFO", dept: "finance", parentId: "ava", says: "Singles at $22–24, a gift trio at $58. About 70% margin." },
  { id: "mia", name: "Mia", title: "Marketing Lead", dept: "marketing", parentId: "ava", says: "Brand voice locked: warm, honest, gift-first." },
  { id: "priya", name: "Priya", title: "Copywriter", dept: "marketing", parentId: "mia", says: "New tagline: “The gift they'll light again and again.”" },
  { id: "sam", name: "Sam", title: "Web Developer", dept: "engineering", parentId: "ava", says: "Landing page is built with your photos and prices." },
];
const LINES: Record<string, string> = {
  ceo: "Watching the floor", ava: "Coordinating", maya: "Comparing Etsy prices", leo: "Building the price list", mia: "Reviewing copy", priya: "Drafting the tagline", sam: "Building the landing page",
};

function useSampleFloor(): FloorNode[] {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setStep((x) => x + 1), 2800);
    return () => window.clearInterval(t);
  }, []);
  return useMemo(() => {
    const order = ["maya", "priya", "leo", "ava", "sam", "mia"];
    const now = order[step % order.length];
    const next = order[(step + 1) % order.length];
    return SAMPLE.map((n) => {
      const live = n.id === now || n.id === next;
      const done = n.id !== "ceo" && !live && (step + SAMPLE.indexOf(n)) % 3 === 0;
      return {
        id: n.id, name: n.name, title: n.title, dept: n.dept, parentId: n.parentId, live, done,
        line: live ? LINES[n.id] : done ? "Delivered" : n.id === "ceo" ? LINES.ceo : "Up next",
        updateId: n.id === now ? `${n.id}-${step}` : undefined,
        updateTs: n.id === now ? Date.now() : undefined,
        updateText: n.id === now ? n.says : undefined,
      };
    });
  }, [step]);
}

export function Landing() {
  const user = useUser();
  const nodes = useSampleFloor();
  const start = user ? "/new" : "/login";
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <header style={{ maxWidth: 1240, margin: "0 auto", padding: "18px 28px", display: "flex", alignItems: "center", gap: 18 }}>
        <Brand />
        <span style={{ flex: 1 }} />
        <a href="#how" className="btn btn-ghost">How it works</a>
        <ThemeToggle />
        {user ? (
          <Link to="/sessions" className="btn">Your sessions</Link>
        ) : (
          <Link to="/login" className="btn">Log in</Link>
        )}
      </header>

      <section style={{ maxWidth: 1240, margin: "0 auto", padding: "40px 28px 30px", display: "grid", gridTemplateColumns: "minmax(0, 0.9fr) minmax(0, 1.1fr)", gap: 40, alignItems: "center" }} className="hero">
        <div>
          <h1 style={{ fontSize: "clamp(40px, 5.2vw, 66px)", lineHeight: 1.02, letterSpacing: "-0.035em", fontWeight: 700 }}>
            Describe a business. Watch a company build it.
          </h1>
          <p style={{ fontSize: 19, lineHeight: 1.5, color: "var(--muted)", marginTop: 20, maxWidth: "34ch" }}>
            An AI Chief of Staff reads your brief, hires the roles your business needs, and splits the launch into tickets. Every agent works on one floor, in view, and you can step in at any moment.
          </p>
          <div style={{ display: "flex", gap: 10, marginTop: 28, flexWrap: "wrap" }}>
            <Link to={start} className="btn btn-primary btn-lg">
              Start a session <ArrowRight size={17} />
            </Link>
            <a href="#how" className="btn btn-lg">See how it works</a>
          </div>
          <p style={{ fontSize: 13.5, color: "var(--faint)", marginTop: 16 }}>Bring a key from Anthropic, Gemini, OpenAI, OpenRouter or Groq for real agents, or try the free demo agents.</p>
        </div>
        <figure style={{ margin: 0 }}>
          <div style={{ height: "min(560px, 62vh)", minHeight: 380, borderRadius: 22, overflow: "hidden", boxShadow: "var(--shadow-3)", border: "1px solid var(--line)", background: "var(--bg)", position: "relative" }}>
            <Suspense fallback={<div className="skeleton" style={{ width: "100%", height: "100%", borderRadius: 0 }} />}>
              <Floor3D nodes={nodes} showcase bubbleMs={2700} />
            </Suspense>
          </div>
          <figcaption style={{ fontSize: 13, color: "var(--faint)", marginTop: 10, display: "flex", gap: 16, flexWrap: "wrap" }}>
            <span>Sample team for a candle shop.</span>
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span style={{ width: 8, height: 8, borderRadius: 9, background: "var(--live)" }} /> working now</span>
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span style={{ width: 8, height: 8, borderRadius: 9, background: "var(--done)" }} /> delivered</span>
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span style={{ width: 14, height: 2, background: "var(--accent)" }} /> reports to</span>
          </figcaption>
        </figure>
      </section>

      <section id="how" style={{ maxWidth: 1240, margin: "0 auto", padding: "70px 28px 30px" }}>
        <h2 style={{ fontSize: 38, lineHeight: 1.08, letterSpacing: "-0.028em", fontWeight: 700, maxWidth: "20ch" }}>From a paragraph to a launched business, in four steps.</h2>
        <ol style={{ listStyle: "none", padding: 0, margin: "36px 0 0", display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 28, borderTop: "1px solid var(--line-2)" }} className="steps">
          {[
            ["Brief", "Add your API key, describe the business in your own words, attach photos or documents, and tick the deliverables you need."],
            ["Team", "Your Chief of Staff proposes a team, with one reason per hire tied to your brief. Remove or add roles, then approve."],
            ["Floor", "The work is split into tickets with dependencies. Every agent posts what it did about once a minute, live on a 3D floor."],
            ["Launch", "Reviewed deliverables land in one place: research, pricing, copy, a website. Your Chief of Staff wraps up with a launch report."],
          ].map(([t, d], i) => (
            <li key={t} style={{ paddingTop: 18, position: "relative" }}>
              <span aria-hidden="true" style={{ position: "absolute", top: -5, left: 0, width: 9, height: 9, borderRadius: 9, background: i === 2 ? "var(--live)" : "var(--accent)" }} />
              <div style={{ fontSize: 13.5, fontWeight: 600, color: i === 2 ? "var(--live-ink)" : "var(--accent)" }}>Step {i + 1}</div>
              <h3 style={{ fontSize: 21, fontWeight: 700, marginTop: 4 }}>{t}</h3>
              <p style={{ color: "var(--muted)", marginTop: 6, fontSize: 15.5 }}>{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section style={{ maxWidth: 1240, margin: "0 auto", padding: "70px 28px", display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 56, alignItems: "center" }} className="split">
        <div aria-hidden="true" style={{ display: "grid", gap: 10, maxWidth: 460 }}>
          <div className="card" style={{ padding: "13px 15px", boxShadow: "var(--shadow-2)" }}>
            <div style={{ fontSize: 13.5, fontWeight: 650 }}>Priya <span style={{ color: "var(--muted)", fontWeight: 500 }}>· Copywriter</span></div>
            <div style={{ fontSize: 12, color: "var(--faint)" }}>just now · T2</div>
            <p style={{ fontSize: 14.5, marginTop: 7 }}>Drafted the tagline, hero line and three product descriptions.</p>
            <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
              <span className="btn btn-sm btn-ghost" style={{ paddingLeft: 8 }}><ThumbsUp size={14} /> Looks good</span>
              <span className="btn btn-sm" style={{ boxShadow: "0 0 0 2px var(--accent)" }}><RotateCcw size={14} /> Ask for changes</span>
            </div>
          </div>
          <div className="card" style={{ padding: 12, background: "var(--accent-soft)", borderColor: "var(--accent-line)", marginLeft: 28 }}>
            <div style={{ fontSize: 14, fontWeight: 650 }}>What should Priya change?</div>
            <div className="field" style={{ marginTop: 6, fontSize: 14, color: "var(--text)" }}>Keep the hero line, but make the tagline about gifting.</div>
            <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 6 }}>Priya finishes this pass, then redoes T2 with your change.</p>
          </div>
        </div>
        <div>
          <h2 style={{ fontSize: 38, lineHeight: 1.08, letterSpacing: "-0.028em", fontWeight: 700, maxWidth: "16ch" }}>You stay in charge the whole way.</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: "24px 0 0", display: "grid", gap: 18 }}>
            <Point icon={<UserCheck size={18} />} title="Approve the team">Nobody is hired until you approve. Every proposed role comes with a reason you can check against your brief.</Point>
            <Point icon={<RotateCcw size={18} />} title="Redo anything from its update">Click any minute-by-minute update to ask for changes. The agent redoes that ticket with your notes, and work that used it is refreshed.</Point>
            <Point icon={<MessageSquareText size={18} />} title="Talk to anyone directly">Message any agent, or your Chief of Staff, who keeps you posted on milestones and wraps up when the work is done.</Point>
          </ul>
        </div>
      </section>

      <section style={{ maxWidth: 1240, margin: "0 auto", padding: "30px 28px 90px", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 28 }} className="split">
        <div style={{ borderTop: "1px solid var(--line-2)", paddingTop: 18 }}>
          <h3 style={{ fontSize: 19, fontWeight: 700, display: "flex", gap: 9, alignItems: "center" }}><KeyRound size={18} color="var(--accent)" /> Your key, your agents</h3>
          <p style={{ color: "var(--muted)", marginTop: 8, maxWidth: "58ch" }}>
            With an API key from Anthropic, Google Gemini, OpenAI, OpenRouter or Groq, each role is a real agent that calls that model directly, billed to your key. The key is held in server memory only and never written to the session files. Without a key, scripted demo agents run the same workflow for free.
          </p>
        </div>
        <div style={{ borderTop: "1px solid var(--line-2)", paddingTop: 18 }}>
          <h3 style={{ fontSize: 19, fontWeight: 700, display: "flex", gap: 9, alignItems: "center" }}><Brain size={18} color="var(--accent)" /> One memory per business</h3>
          <p style={{ color: "var(--muted)", marginTop: 8, maxWidth: "58ch" }}>
            Each session keeps its own memory: your brief, your feedback, decisions and approved results. Every agent reads it before each step. Start a new session for a new idea, and it starts fresh.
          </p>
        </div>
      </section>

      <footer style={{ borderTop: "1px solid var(--line)", background: "var(--panel)" }}>
        <div style={{ maxWidth: 1240, margin: "0 auto", padding: "26px 28px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <Brand />
          <span style={{ flex: 1 }} />
          <Link to={start} className="btn btn-primary">Start a session</Link>
        </div>
      </footer>
    </div>
  );
}

function Point({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <li style={{ display: "flex", gap: 14 }}>
      <span style={{ width: 36, height: 36, borderRadius: 10, background: "var(--accent-soft)", color: "var(--accent)", display: "grid", placeItems: "center", flex: "none" }}>{icon}</span>
      <div>
        <div style={{ fontWeight: 700, fontSize: 16.5 }}>{title}</div>
        <p style={{ color: "var(--muted)", marginTop: 3 }}>{children}</p>
      </div>
    </li>
  );
}
