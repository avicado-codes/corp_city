// Dev-only visual check: drives headless Chromium over CDP through a mock run and saves screenshots.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import WebSocket from "ws";

const WEB = process.env.WEB ?? "http://127.0.0.1:5180";
const API = process.env.API ?? "http://127.0.0.1:8787";
const OUT = process.env.OUT ?? ".impeccable/review";
const [W, H] = (process.env.SIZE ?? "1366x768").split("x").map(Number);
const PHOTOS = process.env.PHOTOS;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn("chromium", ["--headless=new", "--remote-debugging-port=9333", `--window-size=${W},${H}`, "--hide-scrollbars", "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist", "--no-first-run", "--user-data-dir=/tmp/corp-shoot-profile", "about:blank"], { stdio: "ignore" });
process.on("exit", () => chrome.kill());

let target: { webSocketDebuggerUrl: string } | undefined;
for (let i = 0; i < 40 && !target; i++) {
  await sleep(250);
  target = await fetch("http://127.0.0.1:9333/json/list").then((r) => r.json()).then((l: any[]) => l.find((t) => t.type === "page")).catch(() => undefined);
}
const ws = new WebSocket(target!.webSocketDebuggerUrl);
await new Promise((r) => ws.once("open", r));
let id = 0;
const pending = new Map<number, (v: any) => void>();
ws.on("message", (m) => {
  const msg = JSON.parse(String(m));
  if (msg.id && pending.has(msg.id)) pending.get(msg.id)!(msg.result ?? msg.error);
});
const cdp = (method: string, params: object = {}) =>
  new Promise<any>((res) => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
const go = async (url: string) => {
  await cdp("Page.navigate", { url });
  await sleep(1500);
};
const evalJs = async (expr: string) => (await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }))?.result?.value;
const shot = async (name: string) => {
  const r = await cdp("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.data, "base64"));
  console.log("shot", name);
};
const click = (text: string) =>
  evalJs(`(() => { const b=[...document.querySelectorAll('button,a')].find(e=>e.textContent.trim().includes(${JSON.stringify(text)})); if(b){b.click();return true} return false })()`);
const api = (p: string, body?: object) =>
  fetch(API + p, body ? { method: "POST", headers: { "content-type": "application/json", "x-corp-user": "demo" }, body: JSON.stringify(body) } : { headers: { "x-corp-user": "demo" } }).then((r) => r.json());
const state = (runId: string) => api(`/api/runs/${runId}`);
const until = async (runId: string, pred: (s: any) => boolean, ms = 60000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (pred(await state(runId))) return true;
    await sleep(300);
  }
  return false;
};

const tag = `${W}`;
const ONLY = process.env.ONLY; // e.g. "landing" for a quick look
const setValue = (sel: string, value: string) =>
  evalJs(`(() => { const t=document.querySelector(${JSON.stringify(sel)}); const proto=t instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto,'value').set.call(t,${JSON.stringify(value)}); t.dispatchEvent(new Event('input',{bubbles:true})); return true })()`);
const path0 = () => evalJs("location.pathname");

await go(WEB + "/");
await sleep(2500);
await shot(`${tag}-landing`);
await evalJs("window.scrollTo(0, 900)");
await sleep(600);
await shot(`${tag}-landing-2`);
if (ONLY === "landing") process.exit(0);

await go(WEB + "/login");
await shot(`${tag}-login`);
await evalJs(`localStorage.setItem('corp.user', JSON.stringify({ name: 'Demo founder', handle: 'demo' })); localStorage.removeItem('corp.apiKey')`);
await go(WEB + "/new");
await shot(`${tag}-new-empty`);
await click("No key? Use the free demo agents");
await click("Candle shop");
await sleep(300);
if (PHOTOS) {
  const doc = await cdp("DOM.getDocument", {});
  const node = await cdp("DOM.querySelector", { nodeId: doc.root.nodeId, selector: "input[type=file]" });
  const files = fs.readdirSync(PHOTOS).filter((f) => /\.(jpe?g|png|webp|pdf|txt|md)$/i.test(f)).map((f) => path.resolve(PHOTOS, f));
  await cdp("DOM.setFileInputFiles", { nodeId: node.nodeId, files });
  await sleep(500);
}
await shot(`${tag}-new-filled`);
await click("Create session");
for (let i = 0; i < 40 && !String(await path0()).includes("/team"); i++) await sleep(250);
const runId = String(await path0()).split("/")[2];
console.log("run", runId);
await sleep(2500);
await shot(`${tag}-team-forming`);
await until(runId, (s) => s.proposal.ready);
await sleep(1200);
await shot(`${tag}-team-ready`);
await click("Approve");
await sleep(3000);
await shot(`${tag}-floor-early`);
await until(runId, (s) => s.updates.length >= 4, 60000);
await sleep(1500);
await shot(`${tag}-floor-working`);
const st = await state(runId);
const upd = [...st.updates].reverse().find((u: any) => u.ticketId && u.agentId !== "agt_orchestrator");
if (upd) {
  await go(`${WEB}/s/${runId}/agents/${upd.agentId}?update=${upd.id}&redo=1`);
  await sleep(800);
  await setValue("textarea", "Keep the hero line, but make the tagline about gifting.");
  await sleep(300);
  await shot(`${tag}-agent-redo`);
}
await go(`${WEB}/s/${runId}/board`);
await shot(`${tag}-board`);
await go(`${WEB}/s/${runId}/chief`);
await shot(`${tag}-chief`);
await until(runId, (s) => s.run.phase === "done", 120000);
await go(`${WEB}/s/${runId}/floor`);
await sleep(2500);
await shot(`${tag}-floor-done`);
await go(`${WEB}/s/${runId}/work`);
await shot(`${tag}-work`);
const fin = await state(runId);
const site = fin.artifactOrder.map((id: string) => fin.artifacts[id]).find((a: any) => a.kind === "site");
if (site) {
  await go(`${WEB}/s/${runId}/work/${site.id}`);
  await sleep(1000);
  await shot(`${tag}-deliverable-site`);
}
const copy = fin.artifactOrder.map((id: string) => fin.artifacts[id]).find((a: any) => /copy/.test(a.path));
if (copy) {
  await go(`${WEB}/s/${runId}/work/${copy.id}`);
  await shot(`${tag}-deliverable-copy`);
}
const someone = fin.agentOrder.find((id: string) => id !== "agt_orchestrator");
await go(`${WEB}/s/${runId}/agents/${someone}`);
await shot(`${tag}-agent`);
await go(`${WEB}/s/${runId}/memory`);
await shot(`${tag}-memory`);
await go(`${WEB}/s/${runId}/costs`);
await shot(`${tag}-costs`);
await go(`${WEB}/s/${runId}/report`);
await sleep(800);
await shot(`${tag}-report`);
await go(`${WEB}/sessions`);
await shot(`${tag}-sessions`);
ws.close();
chrome.kill();
process.exit(0);
