import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPlannerTools } from "./tools";

/** Build a fully-configured Planner MCP server. A fresh instance is created per
 *  stdio process and (in stateless mode) per HTTP request. */
export function buildMcpServer(): McpServer {
  const server = new McpServer(
    { name: "planner", version: "0.1.0" },
    {
      instructions:
        "Planner is a lightweight SQLite-backed project manager: projects contain tasks, tasks " +
        "may have one level of subtasks, and tasks carry labels. Typical flow: list_projects to " +
        "find a project id, get_project_overview for its whole board in one call, then " +
        "create_task / update_task (or create_tasks / update_tasks for atomic batches) to " +
        "change work. Marking " +
        "a task done or cancelled stamps its completion time automatically. Ids look like " +
        "proj_xxx, task_xxx, lbl_xxx.",
    },
  );
  registerPlannerTools(server);
  return server;
}
