// Streamable HTTP mount for the MCP server (CLAUDE.md §6: "stdio plus
// streamable HTTP at /mcp"). Stateless mode -- no session id, no in-memory
// session state to lose between requests -- which fits a single serverless-
// ish Hono app fine, and keeps every tool call self-contained.

import { Hono } from "hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "./server.js";

export function mcpHttpRoute() {
  const app = new Hono();

  app.all("/mcp", async (c) => {
    // A stateless transport can't be reused across requests (it throws if
    // you try) -- each request gets its own server+transport pair, which
    // is cheap since the tools are just functions, not persistent state.
    const server = createMcpServer();
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    return transport.handleRequest(c.req.raw);
  });

  return app;
}
