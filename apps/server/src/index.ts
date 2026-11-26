import fs from "node:fs";
import Fastify from "fastify";
import multipart from "@fastify/multipart";
import websocket from "@fastify/websocket";
import { config } from "./config.ts";
import { store } from "./store.ts";
import { registerRoutes } from "./routes.ts";
import { registerWs } from "./ws.ts";
import { registerMcp } from "./mcp.ts";
import { registerFileRedirect, startFilesServer } from "./files.ts";
import { repairAfterRestart } from "./commands.ts";

fs.mkdirSync(config.runsDir, { recursive: true });
const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "warn" }, bodyLimit: 4 * 1024 * 1024 });

await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 8 } });
await app.register(websocket);

registerRoutes(app);
registerFileRedirect(app);
registerWs(app);
registerMcp(app);

// Finished sessions are only indexed; unfinished ones load now and get their interrupted work back.
for (const h of store.loadFromDisk()) repairAfterRestart(h);

await app.listen({ port: config.port, host: config.host });
const files = await startFilesServer();
console.log(
  `Corp City server on http://${config.host}:${config.port}  files on :${config.filesPort}  default=${config.provider}` +
    `  profile=${config.liveProfile}  local claude=${config.allowLocalClaude ? "on" : "off"}  runs=${config.runsDir}`,
);

const shutdown = async () => {
  for (const h of store.open()) for (const r of h.running.values()) r.abort.abort(new Error("server stopping"));
  await store.flushAll();
  await Promise.all([app.close(), files.close()]);
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
