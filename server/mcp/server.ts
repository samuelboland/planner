import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPlannerTools } from "./tools";

/** Build a fully-configured Planner MCP server. A fresh instance is created per
 *  stdio process and (in stateless mode) per HTTP request. */
export function buildMcpServer(): McpServer {
  const server = new McpServer(
    { name: "planner", version: "0.1.0" },
    {
      instructions:
        "Planner is a lightweight project manager backed by SQLite. Use these tools to manage " +
        "projects, tasks (with one optional level of subtasks), and labels. Typical flow: " +
        "list_projects to find a project id, list_tasks to inspect work, then create_task / " +
        "update_task / move_task to change it. Statuses: backlog, todo, in_progress, done, " +
        "cancelled. Priorities: none, low, medium, high, urgent. Marking a task done or cancelled " +
        "stamps its completion time automatically. Ids look like proj_xxx, task_xxx, lbl_xxx.",
    },
  );
  registerPlannerTools(server);
  return server;
}
