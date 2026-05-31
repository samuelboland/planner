import { resolveDbPath } from "./db";
import { createApp } from "./http";

const port = Number(process.env.PORT ?? 8787);

createApp().listen(port, () => {
  console.log(`▸ Planner server   http://localhost:${port}`);
  console.log(`  REST API         http://localhost:${port}/api`);
  console.log(`  MCP (HTTP)       http://localhost:${port}/mcp`);
  console.log(`  SQLite           ${resolveDbPath()}`);
});
