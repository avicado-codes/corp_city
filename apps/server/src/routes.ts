import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { CommandSchema, CreateRunSchema, DELIVERABLES, ROLE_CATALOG } from "@corp/shared";
import { config, liveLimits } from "./config.ts";
import { checkKey } from "./providers/llm/index.ts";
import type { RunHandle } from "./runHandle.ts";
import { newId } from "./ids.ts";
import { store } from "./store.ts";
import { createRun, dispatch, startRun } from "./commands.ts";
import { scheduleTick } from "./runtime/scheduler.ts";
import { remember } from "./runtime/memory.ts";
import { startReplay } from "./replay.ts";
import { RuleError } from "./runtime/workflow.ts";

let healthCache: { at: number; claude: string | null; ffmpeg: string | null } | null = null;
function probe() {
  if (healthCache && Date.now() - healthCache.at < 30_000) return healthCache;
  const v = (bin: string, arg: string) => {
    const r = spawnSync(bin, [arg], { encoding: "utf8", timeout: 5000 });
    return r.status === 0 ? (r.stdout || r.stderr).split("\n")[0].trim() : null;
  };
  healthCache = { at: Date.now(), claude: v(config.claudeBin, "--version"), ffmpeg: v(config.ffmpegBin, "-version") };
  return healthCache;
}

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const DOC_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/csv": "csv",
  "application/json": "json",
};
const DOC_EXT = new Set(["pdf", "txt", "md", "csv", "json"]);
const MAX_PHOTOS = 4;
const MAX_DOCS = 4;

/** The logged-in handle (auth is skipped for now: the browser sends the name it stored). */
export function ownerOf(req: { headers: Record<string, unknown> }) {
  const raw = String(req.headers["x-corp-user"] ?? "").trim().toLowerCase();
  return raw ? raw.replace(/[^a-z0-9._@-]/g, "").slice(0, 60) : undefined;
}

/** A session is visible to its owner (and to header-less tools like curl and the e2e script). */
export function canSee(run: { owner?: string } | null | undefined, user: string | undefined) {
  return !user || !run?.owner || run.owner === user;
}

function safeName(name: string, ext: string) {
  const stem = path.basename(name || "document", path.extname(name || "")).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "document";
  return `${stem}.${ext}`;
}

/** The session in the URL, if this user may see it. */
function visible(req: { params: unknown; headers: Record<string, unknown> }): RunHandle | undefined {
  const h = store.get((req.params as { runId: string }).runId);
  return h && canSee(h.state.run, ownerOf(req)) ? h : undefined;
}

export function registerRoutes(app: FastifyInstance) {
  app.get("/api/health", async () => {
    const p = probe();
    return {
      ok: true,
      version: config.version,
      provider: config.provider,
      liveProfile: config.liveProfile,
      limits: liveLimits(config.provider),
      /** What the New session page shows before a session exists: hire caps per mode and the budget. */
      session: {
        demoMaxHires: liveLimits("mock").maxHires,
        liveMaxHires: liveLimits("api").maxHires,
        localMaxHires: liveLimits("claude-code").maxHires,
        budgetUsd: config.runBudgetUsd,
        localClaude: config.allowLocalClaude && !!p.claude,
      },
      claude: p.claude,
      claudeOk: !!p.claude,
      ffmpeg: p.ffmpeg,
      ffmpegOk: !!p.ffmpeg,
    };
  });

  app.get("/api/roles", async () => ROLE_CATALOG);

  app.get("/api/deliverables", async () => DELIVERABLES);

  // Sessions for the logged-in user (all sessions when no user header is sent, e.g. from curl).
  app.get("/api/runs", async (req) => {
    const owner = ownerOf(req);
    return store
      .list()
      .filter((r) => canSee(r, owner))
      .map(({ lastSeq: _seq, ...r }) => r);
  });

  app.post("/api/keys/check", async (req, reply) => {
    const apiKey = String((req.body as any)?.apiKey ?? "").trim();
    const r = await checkKey(apiKey);
    if (!r.ok) return reply.code(400).send(r);
    return r.engine === "api" ? { ok: true, engine: r.engine, label: r.label, vendor: r.llm.vendor, models: { fast: r.llm.fast, strong: r.llm.strong } } : { ok: true, engine: r.engine, label: r.label };
  });

  app.post("/api/runs", async (req, reply) => {
    const body = CreateRunSchema.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: body.error.issues.map((i) => i.message).join("; ") });
    const { apiKey, ...rest } = body.data;
    let llm;
    if (apiKey?.trim()) {
      const r = await checkKey(apiKey.trim());
      if (!r.ok) return reply.code(400).send({ error: r.error });
      if (r.engine === "api") llm = r.llm;
    }
    if (!rest.pitch?.trim()) return reply.code(400).send({ error: "Describe the business first." });
    const h = createRun({ ...rest, apiKey, llm, owner: ownerOf(req), start: (req.body as any)?.start !== false });
    return { runId: h.id };
  });

  app.post<{ Params: { runId: string } }>("/api/runs/:runId/start", async (req, reply) => {
    const h = visible(req);
    if (!h) return reply.code(404).send({ error: "Unknown run" });
    try {
      startRun(h);
      return { ok: true };
    } catch (err) {
      if (err instanceof RuleError) return reply.code(409).send({ error: err.message });
      throw err;
    }
  });

  // Re-supply the key after a server restart (it's never stored on disk).
  app.put<{ Params: { runId: string } }>("/api/runs/:runId/key", async (req, reply) => {
    const h = visible(req);
    if (!h) return reply.code(404).send({ error: "Unknown run" });
    if (h.state.run?.billing !== "api_key") return reply.code(409).send({ error: "This session doesn't use an API key." });
    const apiKey = String((req.body as any)?.apiKey ?? "").trim();
    const r = await checkKey(apiKey);
    if (!r.ok) return reply.code(400).send(r);
    const want = h.state.run.llm?.vendor;
    if (r.engine !== "api" || (want && r.llm.vendor !== want)) return reply.code(400).send({ error: `This session runs on ${want ?? "an API key"}: paste a key from the same provider.` });
    h.apiKey = apiKey;
    scheduleTick(h);
    return { ok: true };
  });

  app.get<{ Params: { runId: string } }>("/api/runs/:runId", async (req, reply) => {
    const h = visible(req);
    if (!h) return reply.code(404).send({ error: "Unknown run" });
    return { ...h.state, needsKey: h.keyBlocking };
  });

  app.get<{ Params: { runId: string }; Querystring: { since?: string } }>("/api/runs/:runId/events", async (req, reply) => {
    const h = visible(req);
    if (!h) return reply.code(404).send({ error: "Unknown run" });
    return h.eventsSince(Number(req.query.since ?? 0));
  });

  app.post<{ Params: { runId: string } }>("/api/runs/:runId/uploads", async (req, reply) => {
    const h = visible(req);
    if (!h) return reply.code(404).send({ error: "Unknown run" });
    if (h.isReplay) return reply.code(409).send({ error: "This is a replay; it's read-only." });
    const added = [];
    const skipped: string[] = [];
    for await (const part of req.files()) {
      const fileExt = path.extname(part.filename || "").slice(1).toLowerCase();
      const imgExt = IMAGE_TYPES[part.mimetype];
      const docExt = DOC_TYPES[part.mimetype] ?? (DOC_EXT.has(fileExt) ? fileExt : undefined);
      const kind = imgExt ? "image" : docExt ? "document" : null;
      const count = (k: string) => h.state.uploads.filter((u) => (u.kind ?? "image") === k).length;
      if (!kind || (kind === "image" && count("image") >= MAX_PHOTOS) || (kind === "document" && count("document") >= MAX_DOCS)) {
        skipped.push(part.filename);
        part.file.resume();
        continue;
      }
      const buf = await part.toBuffer();
      const base = kind === "image" ? `photo-${count("image") + 1}.${imgExt}` : `${count("document") + 1}-${safeName(part.filename, docExt!)}`;
      const rel = `uploads/${base}`;
      fs.writeFileSync(h.resolveInWorkspace(rel), buf);
      const upload = { id: newId("upl"), path: rel, mime: part.mimetype, originalName: part.filename, kind: kind as "image" | "document", size: buf.length };
      h.emit("upload.added", { upload });
      if (kind === "document") remember(h, "ceo", "context", `The CEO shared a document: ${part.filename} (uploads/${base}).`);
      added.push(upload);
    }
    if (!added.length) return reply.code(400).send({ error: `Send up to ${MAX_PHOTOS} photos (JPG, PNG, WebP) and ${MAX_DOCS} documents (PDF, TXT, MD, CSV, JSON).` });
    return { uploads: added, skipped };
  });

  app.post<{ Params: { runId: string } }>("/api/runs/:runId/command", async (req, reply) => {
    if (!visible(req)) return reply.code(404).send({ error: "Unknown run" });
    const cmd = CommandSchema.safeParse({ ...(req.body as object), runId: req.params.runId });
    if (!cmd.success) return reply.code(400).send({ error: cmd.error.issues.map((i) => i.message).join("; ") });
    if (cmd.data.type === "subscribe" || cmd.data.type === "unsubscribe") return reply.code(400).send({ error: "Use the WebSocket to subscribe" });
    try {
      dispatch(cmd.data);
      // A command on a finished session can queue new model work that needs the key again.
      return { ok: true, needsKey: store.get(req.params.runId)?.keyBlocking ?? false };
    } catch (err) {
      if (err instanceof RuleError) return reply.code(409).send({ error: err.message });
      throw err;
    }
  });

  app.post<{ Params: { runId: string }; Body: { speed?: number } }>("/api/runs/:runId/replay", async (req, reply) => {
    if (!visible(req)) return reply.code(404).send({ error: "Unknown run" });
    try {
      const h = startReplay(req.params.runId, Number(req.body?.speed) || undefined);
      return { runId: h.id };
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });
}
