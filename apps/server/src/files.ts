// Agent-made files (sites, deliverables, uploads) on their own origin. The app links to
// /runs/<id>/<path>; the API answers with a redirect to this server, so an agent's HTML never runs
// with the app's origin and can't read its localStorage (where a key may be remembered).
import fs from "node:fs";
import path from "node:path";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import fastifyStatic from "@fastify/static";
import { config } from "./config.ts";
import { store } from "./store.ts";

export function filesOrigin(req: FastifyRequest) {
  const fwd = String(req.headers["x-forwarded-host"] ?? "").split(",")[0].trim();
  const host = (fwd || req.hostname || config.host).replace(/:\d+$/, "");
  return `${req.protocol}://${host}:${config.filesPort}`;
}

/** On the API server: send file requests to the files origin. */
export function registerFileRedirect(app: FastifyInstance) {
  app.get("/runs/*", async (req, reply) => {
    const q = req.url.indexOf("?");
    return reply.redirect(filesOrigin(req) + req.url.slice(0, q < 0 ? undefined : q), 302);
  });
}

export async function startFilesServer() {
  const files = Fastify({ logger: false });
  await files.register(fastifyStatic, { root: config.runsDir, serve: false });
  // Workspace files only: artifacts, site, uploads, wiki. Never the event log, MCP configs (tokens)
  // or an agent's private working directory.
  files.get<{ Params: { runId: string; "*": string } }>("/runs/:runId/*", async (req, reply) => {
    reply.header("access-control-allow-origin", "*");
    reply.header("cross-origin-resource-policy", "cross-origin");
    reply.header("x-content-type-options", "nosniff");
    reply.header("cache-control", "no-store");
    const h = store.get(req.params.runId);
    if (!h) return reply.code(404).send({ error: "Unknown run" });
    const rel = decodeURIComponent(req.params["*"] || "site/index.html");
    let abs: string;
    try {
      abs = h.resolveInWorkspace(rel);
    } catch {
      return reply.code(400).send({ error: "Bad path" });
    }
    if (rel.startsWith("agents/")) return reply.code(403).send({ error: "Private" });
    if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) abs = path.join(abs, "index.html");
    if (!fs.existsSync(abs)) return reply.code(404).send({ error: "Not found" });
    return reply.sendFile(path.relative(h.workspace, abs), h.workspace);
  });
  await files.listen({ port: config.filesPort, host: config.host });
  return files;
}
