// Company tools over MCP Streamable HTTP, stateless: one McpServer per request, scoped to the
// calling agent. The agent's identity comes from its bearer token, never from tool arguments.
import type { FastifyInstance } from "fastify";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { config } from "./config.ts";
import { store } from "./store.ts";
import { callTool, toolsFor } from "./runtime/tools.ts";

export function registerMcp(app: FastifyInstance) {
  app.post("/mcp", async (req, reply) => {
    const auth = String(req.headers.authorization ?? "");
    const owner = store.resolveToken(auth.replace(/^Bearer\s+/i, ""));
    const h = owner && store.get(owner.runId);
    const agent = h && owner && h.state.agents[owner.agentId];
    if (!h || !agent) {
      return reply.code(401).send({ jsonrpc: "2.0", error: { code: -32001, message: "Unknown agent token" }, id: null });
    }

    const server = new McpServer({ name: "company", version: config.version });
    for (const spec of toolsFor(agent)) {
      server.registerTool(spec.name, { description: spec.description, inputSchema: spec.shape }, async (args: Record<string, unknown>) => {
        const res = await callTool(h, agent.id, spec.name, args ?? {});
        return { content: [{ type: "text" as const, text: res.text }], isError: !res.ok };
      });
    }
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    reply.hijack();
    reply.raw.on("close", () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req.raw, reply.raw, req.body);
    } catch (err) {
      console.error("[mcp] request failed", err);
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(500, { "content-type": "application/json" });
        reply.raw.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null }));
      }
    }
  });

  // Stateless server: no standalone SSE stream and no sessions to delete.
  const notAllowed = (_req: unknown, reply: any) =>
    reply.code(405).header("allow", "POST").send({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
  app.get("/mcp", notAllowed);
  app.delete("/mcp", notAllowed);
}
