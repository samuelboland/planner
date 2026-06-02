// Dogfood: drive the Planner stdio MCP server over real JSON-RPC to seed a
// project tracking Planner's own build. Writes to the PRODUCTION db so it shows
// up live in the running web app. This exercises the genuine MCP tool path.
// Idempotent: if the project already exists it reuses it and skips seeding, so
// re-runs don't pile up duplicate projects.
import { spawn } from "node:child_process";

const ROOT = "~/src/planner";
const DB = process.env.PLANNER_DB ?? `${ROOT}/data/planner.db`;

const child = spawn(`${ROOT}/node_modules/.bin/tsx`, [`${ROOT}/server/mcp/stdio.ts`], {
  env: { ...process.env, PLANNER_DB: DB },
  stdio: ["pipe", "pipe", "pipe"],
});

let buf = "";
const pending = new Map();
let nextId = 1;
child.stdout.on("data", (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  }
});
child.stderr.on("data", () => {}); // ready banner goes to stderr; ignore

const rpc = (method, params) =>
  new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });

// Parse the JSON a tool returns in content[0].text
const call = async (name, args) => {
  const r = await rpc("tools/call", { name, arguments: args });
  if (r.error) throw new Error(`${name}: ${r.error.message}`);
  const text = r.result.content[0].text;
  if (r.result.isError) throw new Error(`${name}: ${text}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

// Read a project's summary back through MCP (proves the round-trip), then exit.
async function finish(pid) {
  const proj = await call("get_project", { projectId: pid });
  const tasks = await call("list_tasks", { projectId: pid, parentId: "root" });
  console.log("SUMMARY_TASKCOUNT=" + proj.taskCount);
  console.log("SUMMARY_OPEN=" + proj.openTaskCount);
  console.log("SUMMARY_ROOT_TASKS=" + tasks.length);
  console.log("DONE");
  child.kill();
  process.exit(0);
}

async function main() {
  await rpc("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "dogfood", version: "1.0" },
  });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

  // Labels (idempotent-ish: ignore "already exists")
  const ensureLabel = async (name, color) => {
    try {
      return await call("create_label", { name, color });
    } catch (e) {
      if (String(e.message).includes("already exists")) {
        const all = await call("list_labels", {});
        return all.find((l) => l.name === name);
      }
      throw e;
    }
  };
  const backend = await ensureLabel("backend", "#3b82f6");
  const frontend = await ensureLabel("frontend", "#22c55e");
  const devops = await ensureLabel("devops", "#f97316");
  const meta = await ensureLabel("meta", "#8b5cf6");

  // The project that tracks this very build. Idempotent: reuse it if it already
  // exists (by name) and skip seeding, so re-runs don't create duplicates.
  const PROJECT_NAME = "Planner — build & ship";
  const existing = (await call("list_projects", {})).find(
    (p) => p.name === PROJECT_NAME,
  );
  if (existing) {
    console.log("PROJECT_ID=" + existing.id + " (existing — skipping seed)");
    await finish(existing.id);
    return;
  }
  const project = await call("create_project", {
    name: PROJECT_NAME,
    description:
      "Dogfooding: tracking Planner's own construction via its MCP API. Created by an agent over stdio JSON-RPC against the live DB.",
  });
  const pid = project.id;
  console.log("PROJECT_ID=" + pid);

  // Helper to make a top-level task
  const task = (t) => call("create_task", { projectId: pid, ...t });
  // Helper to nest a subtask under a top-level task (same project, one level).
  const subtask = (parentId, t) =>
    call("create_task", { projectId: pid, parentId, ...t });

  // Backend (done) + subtasks
  const t_backend = await task({
    title: "Backend: SQLite + REST + MCP",
    description: "Shared repository core exposed as REST (web) and MCP (agents).",
    status: "done",
    priority: "urgent",
    labelIds: [backend.id],
  });
  for (const st of [
    "zod schemas + enums (shared source of truth)",
    "better-sqlite3 store (WAL, FK cascade)",
    "repository core logic (projects/tasks/labels)",
    "Express REST API + error mapping",
    "MCP server: 15 tools",
    "stdio transport",
    "stateful Streamable HTTP at /mcp",
  ]) {
    await subtask(t_backend.id, { title: st, status: "done" });
  }

  // Web UI (done)
  const t_web = await task({
    title: "Web UI: Vite + React + shadcn Kanban",
    description: "Sidebar projects, Kanban board, task dialog w/ subtasks + labels.",
    status: "done",
    priority: "high",
    labelIds: [frontend.id],
  });
  for (const st of [
    "shadcn setup (Tailwind v4, dark theme)",
    "TanStack Query hooks w/ polling (live agent edits)",
    "Kanban board + task/project dialogs",
  ]) {
    await subtask(t_web.id, { title: st, status: "done" });
  }

  // Deploy (done)
  const t_deploy = await task({
    title: "Deploy: tailnet-only on your-vps.example.com",
    description: "Bind Tailscale IP, register Traefik route, live at planner.your-vps.example.com.",
    status: "done",
    priority: "high",
    labelIds: [devops.id],
  });
  for (const st of [
    "bind HOST=<tailscale-ip>:8788 (never public)",
    "Traefik dynamic route planner.your-vps.example.com",
    "one-shot systemd installer script",
  ]) {
    await subtask(t_deploy.id, { title: st, status: "done" });
  }
  // systemd enable is the one not-yet-done piece (needs sudo from user)
  await subtask(t_deploy.id, {
    title: "enable systemd unit (run install-systemd.sh w/ sudo)",
    status: "todo",
    priority: "medium",
  });

  // Mobile (done)
  await task({
    title: "Responsive mobile UI",
    description: "Drawer nav, snap-scroll columns, larger tap targets.",
    status: "done",
    priority: "medium",
    labelIds: [frontend.id],
  });

  // Meta (done)
  await task({
    title: "System skill: vps-traefik",
    description: "Documents tailnet-only deploy pattern for future services.",
    status: "done",
    priority: "low",
    labelIds: [meta.id],
  });

  // Real remaining backlog
  await task({
    title: "Register Planner MCP in agent config",
    description: "claude mcp add planner -- npx -y tsx server/mcp/stdio.ts (PLANNER_DB set).",
    status: "todo",
    priority: "medium",
    labelIds: [meta.id],
  });
  await task({
    title: "Drag-and-drop board reordering",
    description: "Currently move via card ⋯ menu. Add dnd for position changes.",
    status: "backlog",
    priority: "low",
    labelIds: [frontend.id],
  });
  await task({
    title: "Automated test suite",
    description: "Promote the throwaway smoke tests into committed tests (vitest).",
    status: "backlog",
    priority: "low",
    labelIds: [backend.id],
  });

  await finish(pid);
}

main().catch((e) => {
  console.error("DOGFOOD_FAIL:", e.message);
  child.kill();
  process.exit(1);
});

setTimeout(() => {
  console.error("TIMEOUT");
  child.kill();
  process.exit(1);
}, 30000);
