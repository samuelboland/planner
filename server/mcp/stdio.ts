#!/usr/bin/env -S npx tsx
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildMcpServer } from "./server";

/**
 * Planner MCP server over stdio — the transport most local agents (Claude
 * Desktop / Claude Code) use. It talks to the same SQLite file as the web app.
 *
 * Wire it up, e.g.:
 *   claude mcp add planner -- npx -y tsx /ABS/PATH/planner/server/mcp/stdio.ts
 */
async function main(): Promise<void> {
  const server = buildMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stdout carries the JSON-RPC protocol — diagnostics MUST go to stderr only.
  console.error("[planner-mcp] ready (stdio)");
}

main().catch((err) => {
  console.error("[planner-mcp] fatal:", err);
  process.exit(1);
});
