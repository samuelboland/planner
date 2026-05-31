import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ZodError } from "zod";
import {
  PRIORITIES,
  TASK_STATUSES,
  createLabelSchema,
  createProjectSchema,
  createTaskSchema,
  moveTaskSchema,
  prioritySchema,
  taskStatusSchema,
  updateLabelSchema,
  updateProjectSchema,
  updateTaskSchema,
} from "../../shared/index";
import * as repo from "../repository";
import { RepositoryError } from "../repository";

type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

/** Wrap a (synchronous) repository call into an MCP tool result, turning
 *  errors into a readable `isError` payload rather than crashing the server. */
function wrap(fn: (args: any) => unknown) {
  return async (args: any): Promise<ToolResult> => {
    try {
      const data = fn(args);
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    } catch (err) {
      let message: string;
      if (err instanceof RepositoryError) {
        message = `${err.code}: ${err.message}`;
      } else if (err instanceof ZodError) {
        message = `validation error: ${err.issues
          .map((i) => `${i.path.join(".") || "(root)"} — ${i.message}`)
          .join("; ")}`;
      } else {
        message = `error: ${(err as Error).message}`;
      }
      return { content: [{ type: "text", text: message }], isError: true };
    }
  };
}

const STATUS_LIST = TASK_STATUSES.join(", ");
const PRIORITY_LIST = PRIORITIES.join(", ");

export function registerPlannerTools(server: McpServer): void {
  // --- Projects ------------------------------------------------------------

  server.registerTool(
    "list_projects",
    {
      title: "List projects",
      description:
        "List projects with task counts. By default returns only active projects; set includeArchived to also include archived ones. Use the returned project `id` (e.g. proj_xxx) for task operations.",
      inputSchema: {
        includeArchived: z
          .boolean()
          .optional()
          .describe("Include archived projects (default false)"),
      },
    },
    wrap(({ includeArchived }) => repo.listProjects({ includeArchived })),
  );

  server.registerTool(
    "create_project",
    {
      title: "Create project",
      description:
        "Create a new project. Returns the created project including its generated id.",
      inputSchema: createProjectSchema.shape,
    },
    wrap((input) => repo.createProject(input)),
  );

  server.registerTool(
    "get_project",
    {
      title: "Get project",
      description: "Get a single project by id, including task counts.",
      inputSchema: { projectId: z.string().describe("Project id, e.g. proj_xxx") },
    },
    wrap(({ projectId }) => {
      const p = repo.getProject(projectId);
      if (!p) throw new RepositoryError("not_found", `project '${projectId}' not found`);
      return p;
    }),
  );

  server.registerTool(
    "update_project",
    {
      title: "Update project",
      description:
        "Update a project's name, description, or status. status is one of: active, archived. Only provided fields change.",
      inputSchema: {
        projectId: z.string().describe("Project id to update"),
        ...updateProjectSchema.shape,
      },
    },
    wrap(({ projectId, ...rest }) => repo.updateProject(projectId, rest)),
  );

  server.registerTool(
    "delete_project",
    {
      title: "Delete project",
      description:
        "Permanently delete a project AND all of its tasks/subtasks (cascade). This cannot be undone. Prefer archiving (update_project status=archived) for reversible hiding.",
      inputSchema: { projectId: z.string().describe("Project id to delete") },
    },
    wrap(({ projectId }) => {
      repo.deleteProject(projectId);
      return { deleted: projectId };
    }),
  );

  // --- Tasks ---------------------------------------------------------------

  server.registerTool(
    "list_tasks",
    {
      title: "List / search tasks",
      description:
        `List tasks with optional filters. Returns tasks ordered by board position. ` +
        `status is one of: ${STATUS_LIST}. priority is one of: ${PRIORITY_LIST}. ` +
        `parentId="root" returns only top-level tasks; parentId=<taskId> returns that task's subtasks. ` +
        `q does a case-insensitive substring search over title and description.`,
      inputSchema: {
        projectId: z.string().optional().describe("Restrict to one project"),
        status: taskStatusSchema.optional(),
        priority: prioritySchema.optional(),
        parentId: z
          .union([z.string(), z.literal("root")])
          .optional()
          .describe('Parent task id, or "root" for top-level tasks only'),
        labelId: z.string().optional().describe("Only tasks carrying this label id"),
        q: z.string().optional().describe("Free-text search over title + description"),
        limit: z.number().int().positive().max(500).optional(),
      },
    },
    wrap((q) => repo.listTasks(q)),
  );

  server.registerTool(
    "create_task",
    {
      title: "Create task",
      description:
        `Create a task in a project. status defaults to "backlog" (one of: ${STATUS_LIST}). ` +
        `priority defaults to "none" (one of: ${PRIORITY_LIST}). ` +
        `Set parentId to make this a subtask of another (top-level) task in the same project. ` +
        `labelIds must reference existing labels (see list_labels / create_label).`,
      inputSchema: createTaskSchema.shape,
    },
    wrap((input) => repo.createTask(input)),
  );

  server.registerTool(
    "create_subtask",
    {
      title: "Create subtask",
      description:
        "Convenience for creating a subtask under an existing top-level task. The subtask inherits the parent's project automatically.",
      inputSchema: {
        parentTaskId: z.string().describe("Top-level task id to nest under"),
        title: z.string().min(1).max(500),
        description: z.string().optional(),
        status: taskStatusSchema.optional(),
        priority: prioritySchema.optional(),
      },
    },
    wrap(({ parentTaskId, title, description, status, priority }) => {
      const parent = repo.getTask(parentTaskId);
      if (!parent) throw new RepositoryError("not_found", `task '${parentTaskId}' not found`);
      return repo.createTask({
        projectId: parent.projectId,
        parentId: parentTaskId,
        title,
        description,
        status,
        priority,
      });
    }),
  );

  server.registerTool(
    "get_task",
    {
      title: "Get task",
      description:
        "Get a single task by id, including its labels and an array of its subtasks.",
      inputSchema: { taskId: z.string().describe("Task id, e.g. task_xxx") },
    },
    wrap(({ taskId }) => {
      const task = repo.getTask(taskId);
      if (!task) throw new RepositoryError("not_found", `task '${taskId}' not found`);
      return { ...task, subtasks: repo.listTasks({ parentId: taskId }) };
    }),
  );

  server.registerTool(
    "update_task",
    {
      title: "Update task",
      description:
        `Update any fields of a task. status one of: ${STATUS_LIST}; priority one of: ${PRIORITY_LIST}. ` +
        `Setting status to done/cancelled stamps completedAt automatically; moving back to an open status clears it. ` +
        `Set parentId to null to promote a subtask to top-level, or to a task id to nest it. ` +
        `labelIds REPLACES the full label set on the task. Only provided fields change.`,
      inputSchema: {
        taskId: z.string().describe("Task id to update"),
        ...updateTaskSchema.shape,
      },
    },
    wrap(({ taskId, ...rest }) => repo.updateTask(taskId, rest)),
  );

  server.registerTool(
    "move_task",
    {
      title: "Move task",
      description:
        `Move a task to a different status column and/or reorder it. ` +
        `If position is omitted, the task is appended to the end of the target column. status one of: ${STATUS_LIST}.`,
      inputSchema: {
        taskId: z.string().describe("Task id to move"),
        ...moveTaskSchema.shape,
      },
    },
    wrap(({ taskId, status, position }) => repo.moveTask(taskId, { status, position })),
  );

  server.registerTool(
    "delete_task",
    {
      title: "Delete task",
      description:
        "Permanently delete a task and all of its subtasks (cascade). This cannot be undone.",
      inputSchema: { taskId: z.string().describe("Task id to delete") },
    },
    wrap(({ taskId }) => {
      repo.deleteTask(taskId);
      return { deleted: taskId };
    }),
  );

  // --- Labels --------------------------------------------------------------

  server.registerTool(
    "list_labels",
    {
      title: "List labels",
      description: "List all labels (id, name, color) available for tagging tasks.",
      inputSchema: {},
    },
    wrap(() => repo.listLabels()),
  );

  server.registerTool(
    "create_label",
    {
      title: "Create label",
      description:
        "Create a label. Names are unique. color is an optional 6-digit hex (e.g. #3b82f6); if omitted one is chosen from a default palette.",
      inputSchema: createLabelSchema.shape,
    },
    wrap((input) => repo.createLabel(input)),
  );

  server.registerTool(
    "set_task_labels",
    {
      title: "Set task labels",
      description:
        "Replace the complete set of labels on a task. Pass an empty array to clear all labels. Every id must reference an existing label.",
      inputSchema: {
        taskId: z.string().describe("Task id"),
        labelIds: z.array(z.string()).describe("Full set of label ids to apply"),
      },
    },
    wrap(({ taskId, labelIds }) => repo.updateTask(taskId, { labelIds })),
  );

  server.registerTool(
    "update_label",
    {
      title: "Update label",
      description:
        "Rename a label and/or change its color. color is a 6-digit hex (e.g. #3b82f6). Names are unique. Only provided fields change; the new name/color applies everywhere the label is used.",
      inputSchema: {
        labelId: z.string().describe("Label id to update, e.g. lbl_xxx"),
        ...updateLabelSchema.shape,
      },
    },
    wrap(({ labelId, ...rest }) => repo.updateLabel(labelId, rest)),
  );

  server.registerTool(
    "delete_label",
    {
      title: "Delete label",
      description:
        "Permanently delete a label. It is removed from every task currently carrying it (the tasks themselves are kept). This cannot be undone.",
      inputSchema: { labelId: z.string().describe("Label id to delete") },
    },
    wrap(({ labelId }) => {
      repo.deleteLabel(labelId);
      return { deleted: labelId };
    }),
  );
}
