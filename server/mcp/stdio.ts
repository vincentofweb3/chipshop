#!/usr/bin/env node
// Stdio entrypoint for desktop MCP clients (CLAUDE.md §6: "stdio plus
// streamable HTTP"). Run with `npx chipshop-mcp` once published, or
// `tsx server/mcp/stdio.ts` locally.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcpServer } from "./server.js";

const server = createMcpServer();
const transport = new StdioServerTransport();
await server.connect(transport);
