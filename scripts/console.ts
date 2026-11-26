// Dev-only: open a URL in headless Chromium and print console errors and uncaught exceptions.
import { spawn } from "node:child_process";
import WebSocket from "ws";
const url = process.argv[2];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("chromium", ["--headless=new", "--remote-debugging-port=9334", "--window-size=1366,768", "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--no-first-run", "--user-data-dir=/tmp/corp-console-profile", "about:blank"], { stdio: "ignore" });
let t: any;
for (let i = 0; i < 40 && !t; i++) {
  await sleep(250);
  t = await fetch("http://127.0.0.1:9334/json/list").then((r) => r.json()).then((l: any[]) => l.find((x) => x.type === "page")).catch(() => undefined);
}
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => ws.once("open", r));
let id = 0;
const send = (method: string, params: object = {}) => ws.send(JSON.stringify({ id: ++id, method, params }));
ws.on("message", (m) => {
  const msg = JSON.parse(String(m));
  if (msg.method === "Runtime.exceptionThrown") console.log("EXC", msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  if (msg.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(msg.params.type)) console.log(msg.params.type.toUpperCase(), msg.params.args.map((a: any) => a.value ?? a.description).join(" ").slice(0, 4000));
});
send("Runtime.enable");
send("Page.enable");
send("Page.navigate", { url: url.replace("/s/", "/login?x=").split("?x=")[0] });
await sleep(800);
send("Runtime.evaluate", { expression: `localStorage.setItem('corp.user', JSON.stringify({ name: 'Demo founder', handle: 'demo' }))` });
send("Page.navigate", { url });
await sleep(4000);
ws.on("message", (m) => {
  const msg = JSON.parse(String(m));
  if (msg.id === 999) console.log("DOM", JSON.stringify(msg.result?.result?.value));
});
ws.send(JSON.stringify({ id: 999, method: "Runtime.evaluate", params: { expression: process.env.EXPR ?? "({path: location.pathname, len: document.getElementById('root').innerHTML.length, text: document.body.innerText.slice(0, 300)})", returnByValue: true } }));
await sleep(500);
if (process.argv[3]) {
  ws.on("message", (m) => {
    const msg = JSON.parse(String(m));
    if (msg.id === 1000) (globalThis as any).fs.writeFileSync(process.argv[3], Buffer.from(msg.result.data, "base64"));
  });
  (globalThis as any).fs = await import("node:fs");
  ws.send(JSON.stringify({ id: 1000, method: "Page.captureScreenshot", params: { format: "png" } }));
  await sleep(1500);
}
chrome.kill();
process.exit(0);
