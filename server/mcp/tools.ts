import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ZodError } from "zod";
import {
  bulkCreateTasksSchema,
  bulkUpdateTasksSchema,
  createLabelSchema,
  createProjectSchema,
  createTaskSchema,
  prioritySchema,
  taskStatusSchema,
  updateLabelSchema,
  updateProjectSchema,
  updateTaskSchema,
} from "../../shared/index";
import type { Project, Task } from "../../shared/index";
import * as repo from "../repository";
import { RepositoryError } from "../repository";
import type { OverviewCard, OverviewColumn } from "../repository";

type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

/** Turn a thrown error into a readable `isError` payload rather than
 *  crashing the server. */
function formatError(err: unknown): ToolResult {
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

/** Serialize a success payload as COMPACT JSON (no pretty-print whitespace).
 *  The JSON stays in content[0] so content[0]-parsing clients keep working;
 *  an optional human-readable `note` (e.g. a truncation hint) trails it. */
function ok(data: unknown, note?: string): ToolResult {
  const content: ToolResult["content"] = [
    { type: "text", text: JSON.stringify(data) },
  ];
  if (note) content.push({ type: "text", text: note });
  return { content };
}

/** Wrap a (synchronous) repository call into an MCP tool result. */
function wrap(fn: (args: any) => unknown) {
  return async (args: any): Promise<ToolResult> => {
    try {
      return ok(fn(args));
    } catch (err) {
      return formatError(err);
    }
  };
}

// --- Lean projections for list/search results ------------------------------
// List tools return compact summaries; callers fetch the full record (with
// full description, timestamps, board position, label colors) via get_task /
// get_project. This is the single biggest token lever — a task list row drops
// from ~185 to ~45 tokens — without removing any capability.

const TASK_LIST_DEFAULT = 50;
const DESC_PREVIEW = 140;

/** Strip keys whose value is undefined so compact JSON stays compact. */
function pruned<T extends Record<string, unknown>>(o: T): T {
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

function preview(s: string | null): string | undefined {
  if (!s) return undefined;
  return s.length > DESC_PREVIEW ? `${s.slice(0, DESC_PREVIEW)}…` : s;
}

/** Compact task summary. Labels are names only — call list_labels for ids.
 *  projectId is dropped when the caller already pinned a project (it would be
 *  the same on every row); present otherwise so cross-project rows stay
 *  self-describing. */
function leanTask(t: Task, opts?: { omitProjectId?: boolean }) {
  return pruned({
    id: t.id,
    projectId: opts?.omitProjectId ? undefined : t.projectId,
    parentId: t.parentId ?? undefined,
    title: t.title,
    status: t.status,
    priority: t.priority === "none" ? undefined : t.priority,
    labels: t.labels.length ? t.labels.map((l) => l.name) : undefined,
    subtasks: t.subtaskCount
      ? `${t.completedSubtaskCount}/${t.subtaskCount}`
      : undefined,
    description: preview(t.description),
  });
}

/** Overview subtask row: keeps status (it can differ from the parent's
 *  column); drops projectId/parentId (both implied by nesting). */
function leanOverviewSubtask(t: Task) {
  return pruned({
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority === "none" ? undefined : t.priority,
    labels: t.labels.length ? t.labels.map((l) => l.name) : undefined,
    description: preview(t.description),
  });
}

/** Overview card: status is omitted (the column implies it). parentId only
 *  survives on hoisted orphan subtasks, where it points at the hidden
 *  completed parent. */
function leanOverviewCard(t: OverviewCard) {
  return pruned({
    id: t.id,
    parentId: t.parentId ?? undefined,
    title: t.title,
    priority: t.priority === "none" ? undefined : t.priority,
    labels: t.labels.length ? t.labels.map((l) => l.name) : undefined,
    description: preview(t.description),
    subtasks: t.subtasks.length ? t.subtasks.map(leanOverviewSubtask) : undefined,
  });
}

function leanOverviewColumn(col: OverviewColumn) {
  return Array.isArray(col) ? col.map(leanOverviewCard) : col;
}

function leanProject(p: Project) {
  return pruned({
    id: p.id,
    name: p.name,
    status: p.status,
    taskCount: p.taskCount,
    openTaskCount: p.openTaskCount,
    description: preview(p.description),
  });
}

export function registerPlannerTools(server: McpServer): void {
  // --- Projects ------------------------------------------------------------

  server.registerTool(
    "list_projects",
    {
      title: "List projects",
      description:
        "List projects with task counts (compact summaries; use get_project for a project's full detail). By default returns only active projects; set includeArchived to also include archived ones. Use the returned project `id` (e.g. proj_xxx) for task operations.",
      inputSchema: {
        includeArchived: z
          .boolean()
          .optional()
          .describe("Include archived projects (default false)"),
      },
    },
    wrap(({ includeArchived }) =>
      repo.listProjects({ includeArchived }).map(leanProject),
    ),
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
    "get_project_overview",
    {
      title: "Project overview",
      description:
        "Whole-project view in ONE call: the project plus all of its tasks grouped into board " +
        "columns (backlog/todo/in_progress/done/cancelled, position order), with subtasks nested " +
        "under their parent. Top-level rows omit status (the column implies it); nested subtasks " +
        "carry their own. By default the done/cancelled columns collapse to {count: N} (top-level " +
        "tasks hidden) — set includeCompleted to list them; an open subtask of a completed parent " +
        "is always shown, hoisted into its own status column with parentId set. Rows are compact — " +
        "use get_task for full detail.",
      inputSchema: {
        projectId: z.string().describe("Project id, e.g. proj_xxx"),
        includeCompleted: z
          .boolean()
          .optional()
          .describe(
            "List tasks in the done/cancelled columns instead of collapsing them to a count (default false)",
          ),
      },
    },
    wrap(({ projectId, includeCompleted }) => {
      const { project, board } = repo.getProjectOverview(projectId, {
        includeCompleted,
      });
      return {
        project,
        board: Object.fromEntries(
          Object.entries(board).map(([s, col]) => [s, leanOverviewColumn(col)]),
        ),
      };
    }),
  );

  server.registerTool(
    "update_project",
    {
      title: "Update project",
      description:
        "Update a project's name, description, or status. Only provided fields change.",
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
        `List/search tasks with optional filters, ordered by board position. ` +
        `Returns compact summaries — call get_task for a task's full detail (description, timestamps, position). ` +
        `Defaults to the first ${TASK_LIST_DEFAULT} matches; pass limit (max 500) to widen. ` +
        `parentId="root" returns only top-level tasks; parentId=<taskId> returns that task's subtasks. ` +
        `Filter by label name (case-insensitive) via label, or by id via labelId. ` +
        `q is a case-insensitive substring search over title and description.`,
      inputSchema: {
        projectId: z.string().optional().describe("Restrict to one project"),
        status: taskStatusSchema.optional(),
        priority: prioritySchema.optional(),
        parentId: z
          .union([z.string(), z.literal("root")])
          .optional()
          .describe('Parent task id, or "root" for top-level tasks only'),
        labelId: z.string().optional().describe("Only tasks carrying this label id"),
        label: z
          .string()
          .optional()
          .describe(
            "Only tasks carrying this label NAME (case-insensitive) — avoids a list_labels id lookup",
          ),
        q: z.string().optional().describe("Free-text search over title + description"),
        limit: z.number().int().positive().max(500).optional(),
      },
    },
    async ({ limit, ...filters }) => {
      try {
        const effective = limit ?? TASK_LIST_DEFAULT;
        // Fetch one extra row so we can honestly flag (not silently hide)
        // when more tasks match than we return.
        const rows = repo.listTasks({ ...filters, limit: effective + 1 });
        const truncated = rows.length > effective;
        // The query already pins one project → per-row projectId is redundant.
        const omitProjectId = filters.projectId !== undefined;
        const page = (truncated ? rows.slice(0, effective) : rows).map((t) =>
          leanTask(t, { omitProjectId }),
        );
        const note = truncated
          ? `Showing the first ${effective} matching tasks (more exist). Narrow with filters (projectId, status, priority, label, labelId, q) or raise \`limit\` (max 500); use get_task for one task's full detail.`
          : undefined;
        return ok(page, note);
      } catch (err) {
        return formatError(err);
      }
    },
  );

  server.registerTool(
    "create_task",
    {
      title: "Create task",
      description:
        `Create a task in a project. status defaults to "backlog", priority to "none". ` +
        `Set parentId to nest this as a subtask of a top-level task in the same project. ` +
        `labelIds must reference existing labels (see list_labels / create_label).`,
      inputSchema: createTaskSchema.shape,
    },
    wrap((input) => repo.createTask(input)),
  );

  server.registerTool(
    "create_tasks",
    {
      title: "Bulk create tasks",
      description:
        `Create many tasks in one project in ONE atomic call (max 100 including subtasks) — ` +
        `all-or-nothing: if any item fails, nothing is created and the error names the failing ` +
        `item. Each item takes the same fields as create_task (minus projectId) plus an optional ` +
        `subtasks array of the same shape (one level — subtasks cannot nest). Ideal for laying ` +
        `out a plan without per-task round-trips. Returns compact summaries with generated ids, ` +
        `subtasks nested.`,
      inputSchema: bulkCreateTasksSchema.shape,
    },
    wrap((input) =>
      repo.createTasksBulk(input).map((card) => ({
        ...leanTask(card, { omitProjectId: true }),
        subtasks: card.subtasks.length
          ? card.subtasks.map((s) => leanOverviewSubtask(s))
          : undefined,
      })),
    ),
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
      return {
        ...task,
        subtasks: repo
          .listTasks({ parentId: taskId })
          .map((t) => leanTask(t, { omitProjectId: true })),
      };
    }),
  );

  server.registerTool(
    "update_task",
    {
      title: "Update task",
      description:
        `Update any fields of a task; only provided fields change. ` +
        `Setting status to done/cancelled stamps completedAt automatically; reopening clears it. ` +
        `Change status to move between board columns; to reorder within a column set position ` +
        `(get_task shows current positions, which the compact list/search results omit). ` +
        `Set parentId to null to promote a subtask to top-level, or to a task id to nest it. ` +
        `labelIds REPLACES the full label set on the task (pass [] to clear).`,
      inputSchema: {
        taskId: z.string().describe("Task id to update"),
        ...updateTaskSchema.shape,
      },
    },
    wrap(({ taskId, ...rest }) => repo.updateTask(taskId, rest)),
  );

  server.registerTool(
    "update_tasks",
    {
      title: "Bulk update tasks",
      description:
        `Apply up to 100 task updates in ONE atomic call — all-or-nothing: if any item fails, ` +
        `nothing is applied and the error names the failing item. Each item is a taskId plus the ` +
        `same fields as update_task (same semantics: labelIds replaces the label set, ` +
        `done/cancelled stamps completedAt, position/parentId move tasks). Items apply in order. ` +
        `Returns compact summaries of the updated tasks — use get_task for full detail.`,
      inputSchema: bulkUpdateTasksSchema.shape,
    },
    wrap(({ updates }) =>
      repo.updateTasksBulk(updates).map((t) => leanTask(t)),
    ),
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
    "update_label",
    {
      title: "Update label",
      description:
        "Rename a label and/or change its color. Names are unique. Only provided fields change; the change applies everywhere the label is used.",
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
