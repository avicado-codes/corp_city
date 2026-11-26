import type { FastifyInstance } from "fastify";
import { CommandSchema, type ServerFrame } from "@corp/shared";
import { config } from "./config.ts";
import { store } from "./store.ts";
import { dispatch } from "./commands.ts";
import { RuleError } from "./runtime/workflow.ts";
import { canSee, ownerOf } from "./routes.ts";

export function registerWs(app: FastifyInstance) {
  app.get("/ws", { websocket: true }, (socket, req) => {
    // Browsers can't set headers on a WebSocket, so the app passes its user handle as ?user=.
    const user = ownerOf({ headers: { "x-corp-user": (req.query as { user?: string })?.user ?? "" } });
    const subs = new Map<string, () => void>();
    const send = (f: ServerFrame) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(f));
    };
    send({ type: "hello", version: config.version, provider: config.provider });

    socket.on("message", (raw) => {
      let data: unknown;
      try {
        data = JSON.parse(String(raw));
      } catch {
        return send({ type: "ack", ok: false, error: "Invalid JSON", command: "?" });
      }
      const parsed = CommandSchema.safeParse(data);
      if (!parsed.success) {
        return send({ type: "ack", ok: false, error: parsed.error.issues.map((i) => i.message).join("; "), command: String((data as any)?.type) });
      }
      const cmd = parsed.data;
      if (cmd.type === "subscribe") {
        const h = store.get(cmd.runId);
        if (!h || !canSee(h.state.run, user)) return send({ type: "ack", ok: false, error: "Unknown run", command: cmd.type });
        subs.get(cmd.runId)?.();
        // Attach first so nothing emitted during catch-up is lost; the client dedupes by seq.
        const buffered: ServerFrame[] = [];
        let catching = true;
        const off = h.on((event) => (catching ? buffered.push({ type: "event", event }) : send({ type: "event", event })));
        subs.set(cmd.runId, off);
        const history = h.eventsSince(cmd.sinceSeq ?? 0);
        for (const event of history) send({ type: "event", event });
        const last = history.at(-1)?.seq ?? cmd.sinceSeq ?? 0;
        catching = false;
        for (const f of buffered) if (f.type === "event" && f.event.seq > last) send(f);
        send({ type: "caught_up", runId: cmd.runId, lastSeq: h.state.lastSeq });
        return send({ type: "ack", ok: true, command: cmd.type });
      }
      if (cmd.type === "unsubscribe") {
        subs.get(cmd.runId)?.();
        subs.delete(cmd.runId);
        return send({ type: "ack", ok: true, command: cmd.type });
      }
      if (!canSee(store.get(cmd.runId)?.state.run, user)) return send({ type: "ack", ok: false, error: "Unknown run", command: cmd.type });
      try {
        dispatch(cmd);
        send({ type: "ack", ok: true, command: cmd.type });
      } catch (err) {
        const msg = err instanceof RuleError ? err.message : "Something went wrong";
        if (!(err instanceof RuleError)) console.error("[ws] command failed", err);
        send({ type: "ack", ok: false, error: msg, command: cmd.type });
      }
    });

    socket.on("close", () => {
      for (const off of subs.values()) off();
      subs.clear();
    });
  });
}
