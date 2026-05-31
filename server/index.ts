import { resolveDbPath } from "./db";
import { createApp } from "./http";

const port = Number(process.env.PORT ?? 8787);

/**
 * Bind address. Defaults to loopback so the server is never exposed by
 * accident. In production, set HOST to the private network IP (e.g. <private network-ip>) so
 * only private network devices (and reverse-proxy, via host networking) can reach it — never
 * the public internet. Set HOST=0.0.0.0 only if you really mean "all
 * interfaces".
 */
const host = process.env.HOST ?? "127.0.0.1";

createApp().listen(port, host, () => {
  const shown = host === "0.0.0.0" ? "localhost" : host;
  console.log(`▸ Planner server   http://${shown}:${port}`);
  console.log(`  bind             ${host}:${port}`);
  console.log(`  REST API         http://${shown}:${port}/api`);
  console.log(`  MCP (HTTP)       http://${shown}:${port}/mcp`);
  console.log(`  SQLite           ${resolveDbPath()}`);
});
