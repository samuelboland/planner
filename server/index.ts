import "./instrument";
import "./otel";
import { resolveDbPath } from "./db";
import { createApp } from "./http";

const port = Number(process.env.PORT ?? 8787);

// Defaults to loopback. Set HOST to a specific interface address to restrict
// access, or HOST=0.0.0.0 to bind all interfaces.
const host = process.env.HOST ?? "127.0.0.1";

createApp().listen(port, host, () => {
  const shown = host === "0.0.0.0" ? "localhost" : host;
  console.log(`▸ Planner server   http://${shown}:${port}`);
  console.log(`  bind             ${host}:${port}`);
  console.log(`  REST API         http://${shown}:${port}/api`);
  console.log(`  MCP (HTTP)       http://${shown}:${port}/mcp`);
  console.log(`  SQLite           ${resolveDbPath()}`);
});
