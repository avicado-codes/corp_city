// End-to-end driver: pitch → approve → (optional CEO rejection) → launch report.
// Usage: npm run e2e -- [--provider mock|claude-code] [--photos <dir>] [--reject] [--redo] [--pitch "..."] [--timeout 600]
//   --redo: answer the first copywriter live update with "redo" (the new update.respond flow).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";
import type { AnyEvent, ServerFrame } from "@corp/shared";

const BASE = process.env.CORP_URL ?? "http://127.0.0.1:8787";
const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string, d?: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const provider = opt("provider");
const until = opt("until", "report"); // "proposal" stops before hiring (cheapest live check)
const timeoutS = Number(opt("timeout", "600"));
const PITCH =
  opt("pitch") ??
  "I make small-batch soy candles by hand at home: cedar, vanilla-chai and sea salt. I want to start selling online, mostly as gifts. I've got three product photos. I need a website and a price that actually makes me money.";

const t0 = Date.now();
const stamp = () => `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s`;
const log = (...a: unknown[]) => console.log(stamp(), ...a);

async function api(p: string, init?: RequestInit) {
  const r = await fetch(BASE + p, init);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p}: ${r.status} ${JSON.stringify(body)}`);
  return body as any;
}

function photosDir(): string {
  const d = opt("photos");
  if (d) return d;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "corp-photos-"));
  const colors = ["0x8a5a44", "0x5c6b4f", "0x3d4f6b"];
  colors.forEach((c, i) =>
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${c}:s=1200x900`, "-vf", "drawbox=x=480:y=200:w=240:h=420:color=0xf3e6cf:t=fill", "-frames:v", "1", path.join(tmp, `candle-${i + 1}.jpg`)]),
  );
  return tmp;
}

const health = await api("/api/health");
log(`server ok · provider=${provider ?? health.provider} · claude=${health.claudeOk} · ffmpeg=${health.ffmpegOk}`);

const { runId } = await api("/api/runs", {
  method: "POST",
  headers: { "content-type": "application/json", "x-corp-user": "e2e" },
  body: JSON.stringify({
    pitch: PITCH,
    deliverables: (opt("deliverables") ?? "research,pricing,copy,website").split(","),
    start: false,
    ...(provider ? { provider } : {}),
    ...(process.env.KEY_FOR_E2E ? { apiKey: process.env.KEY_FOR_E2E } : {}),
  }),
});
log(`run ${runId}`);

const dir = photosDir();
const form = new FormData();
for (const f of fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).slice(0, 3)) {
  const mime = f.endsWith(".png") ? "image/png" : f.endsWith(".webp") ? "image/webp" : "image/jpeg";
  form.append("photos", new Blob([fs.readFileSync(path.join(dir, f))], { type: mime }), f);
}
const up = await api(`/api/runs/${runId}/uploads`, { method: "POST", body: form });
log(`uploaded ${up.uploads.length} photos`);

const ws = new WebSocket(BASE.replace(/^http/, "ws") + "/ws");
await new Promise((r) => ws.once("open", r));
const cmd = (c: object) => ws.send(JSON.stringify({ runId, ...c }));
cmd({ type: "subscribe" });

const names: Record<string, string> = {};
const tkeys: Record<string, string> = {};
let rejected = false;
let redone = false;
let updates = 0;
const arts: Record<string, { title: string; version: number }> = {};
let finished = false;

const done = new Promise<void>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`timed out after ${timeoutS}s`)), timeoutS * 1000);
  ws.on("message", (raw) => {
    const f = JSON.parse(String(raw)) as ServerFrame;
    if (f.type === "ack" && !f.ok) log(`✗ ${f.command}: ${f.error}`);
    if (f.type !== "event") return;
    const e = f.event as AnyEvent;
    const who = (id?: string) => (id ? names[id] ?? id : "");
    switch (e.type) {
      case "agent.hired":
        names[e.payload.agent.id] = `${e.payload.agent.name}/${e.payload.agent.title}`;
        if (e.payload.agent.roleId !== "orchestrator") log(`👋 hired ${names[e.payload.agent.id]}`);
        break;
      case "run.phase_changed":
        log(`▶ phase ${e.payload.from} → ${e.payload.to}`);
        if (e.payload.to === "awaiting_approval" && until !== "proposal") setTimeout(() => cmd({ type: "org.approve" }), 300);
        break;
      case "org.role_proposed":
        log(`✨ proposed ${e.payload.title}: ${e.payload.reason}`);
        break;
      case "org.proposal_ready":
        log(`🏢 ${e.payload.companyName}: team of ${e.payload.roles.length} ready`);
        if (until === "proposal") {
          finished = true;
          clearTimeout(timer);
          setTimeout(resolve, 1500); // let the Orchestrator's reply land
        }
        break;
      case "chat.message":
        log(`💬 ${e.payload.message.from === "ceo" ? "CEO" : who(e.payload.message.from)}: ${e.payload.message.text.slice(0, 160)}`);
        // The mock (or a real Orchestrator) may ask a question first; answer once.
        if (e.payload.message.from !== "ceo" && e.payload.message.threadId === "orchestrator" && /\?\s*$/.test(e.payload.message.text)) {
          setTimeout(() => cmd({ type: "chat.send", to: "orchestrator", text: "Mostly gift buyers. Website first; just build the team." }), 300);
        }
        break;
      case "ticket.created":
        tkeys[e.payload.ticket.id] = e.payload.ticket.key;
        log(`🎫 ${e.payload.ticket.key} ${e.payload.ticket.title} → ${who(e.payload.ticket.ownerId)} [${e.payload.ticket.status}]`);
        break;
      case "ticket.status_changed":
        log(`   ${tkeys[e.payload.ticketId]} ${e.payload.from} → ${e.payload.to}${e.payload.note ? ` (${e.payload.note.slice(0, 80)})` : ""}`);
        break;
      case "agent.tool_started":
        if (!e.payload.tool.includes("update_status") && !e.payload.tool.includes("get_ticket")) log(`   🔧 ${who(e.payload.agentId)}: ${e.payload.label}`);
        break;
      case "artifact.submitted": {
        const a = e.payload.artifact;
        log(`📦 ${who(a.authorId)} submitted ${a.title} (${a.path})`);
        arts[a.id] = { title: a.title, version: a.version };
        break;
      }
      case "artifact.reviewed": {
        const a = arts[e.payload.artifactId];
        if (flag("reject") && !rejected && e.payload.verdict === "approved" && a && /copy/i.test(a.title) && a.version === 1) {
          rejected = true;
          log("   🙅 CEO rejects the copy");
          setTimeout(() => cmd({ type: "artifact.review", artifactId: e.payload.artifactId, verdict: "changes_requested", notes: "Too generic. Lean into gifting." }), 200);
        }
        log(`   ${e.payload.verdict === "approved" ? "✅" : "✎"} reviewed by ${e.payload.by === "ceo" ? "CEO" : who(e.payload.by)}${e.payload.notes ? `: ${e.payload.notes.slice(0, 80)}` : ""}`);
        break;
      }
      case "agent.turn_completed":
        if (!e.payload.ok) log(`   ⚠ ${who(e.payload.agentId)} turn failed: ${e.payload.error}`);
        break;
      case "usage.rate_limit":
        log(`   ⏱ Pro usage window ${e.payload.window}: ${e.payload.status}`);
        break;
      case "budget.warning":
      case "budget.exceeded":
        log(`   💸 ${e.type} ${e.payload.scope} $${e.payload.spentUsd.toFixed(3)} / $${e.payload.capUsd}`);
        break;
      case "system.error":
        log(`   ❗ ${e.payload.message}`);
        break;
      case "memory.added":
        log(`   🧠 memory (${e.payload.entry.kind}): ${e.payload.entry.text.slice(0, 100)}`);
        break;
      case "agent.update": {
        const u = e.payload.update;
        updates++;
        log(`   📣 ${who(u.agentId)}${u.final ? " (final)" : ""}: ${u.summary.slice(0, 120)}`);
        if (flag("redo") && !redone && /Copywriter/.test(who(u.agentId)) && u.ticketId) {
          redone = true;
          log("   🔁 CEO asks the copywriter to redo");
          setTimeout(() => cmd({ type: "update.respond", updateId: u.id, verdict: "redo", text: "Make the tagline about gifting." }), 200);
        }
        break;
      }
      case "update.responded":
        log(`   ↩ update ${e.payload.verdict}${e.payload.text ? `: ${e.payload.text}` : ""}`);
        break;
      case "report.published":
        finished = true;
        clearTimeout(timer);
        resolve();
        break;
    }
  });
});

// Files are in: hand the pitch to the Chief of Staff.
setTimeout(() => void api(`/api/runs/${runId}/start`, { method: "POST" }), 300);

try {
  await done;
} catch (err) {
  log(`✗ ${(err as Error).message}`);
}
const state = await api(`/api/runs/${runId}`);
console.log("\n──────── summary");
console.log(`run        ${runId}  (${finished ? "launched" : "incomplete"}) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(`company    ${state.run.companyName}`);
console.log(`team       ${state.agentOrder.map((id: string) => state.agents[id].title).join(", ")}`);
console.log(`tickets    ${state.ticketOrder.map((id: string) => `${state.tickets[id].key}:${state.tickets[id].status}`).join(" ")}`);
console.log(`artifacts  ${state.artifactOrder.map((id: string) => state.artifacts[id].path).join(", ")}`);
console.log(`cost       $${state.ledger.totalUsd.toFixed(4)} ${state.run.billing === "demo" ? "simulated" : "spent"}`);
console.log(`updates    ${updates} live updates · memory ${state.memory.length} entries`);
console.log(`site       ${BASE}/runs/${runId}/site/index.html`);
ws.close();
process.exit(finished ? 0 : 1);
