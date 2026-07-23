import { z } from "zod";
import { prioritySchema, projectStatusSchema, taskStatusSchema } from "./enums";

/** Hex color like #3b82f6. */
export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex like #3b82f6");

// ---------------------------------------------------------------------------
// Entities (shapes returned by the API / MCP tools)
// ---------------------------------------------------------------------------

export const labelSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: hexColorSchema,
});
export type Label = z.infer<typeof labelSchema>;

export const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: projectStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Total tasks (including subtasks) belonging to the project. */
  taskCount: z.number().int(),
  /** Tasks in an open status (backlog/todo/in_progress). */
  openTaskCount: z.number().int(),
});
export type Project = z.infer<typeof projectSchema>;

export const taskSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  /** Parent task id when this is a subtask, else null. */
  parentId: z.string().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  status: taskStatusSchema,
  priority: prioritySchema,
  /** Sort key within (project, status); lower sorts first. */
  position: z.number(),
  labels: z.array(labelSchema),
  subtaskCount: z.number().int(),
  completedSubtaskCount: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Set when status becomes done/cancelled, cleared otherwise. */
  completedAt: z.string().nullable(),
});
export type Task = z.infer<typeof taskSchema>;

// ---------------------------------------------------------------------------
// Input DTOs (validated identically by REST and MCP)
// ---------------------------------------------------------------------------

const nameField = z.string().trim().min(1, "Required").max(200);
const titleField = z.string().trim().min(1, "Required").max(500);
const descriptionField = z.string().max(20_000);

export const createProjectSchema = z.object({
  name: nameField,
  description: descriptionField.optional(),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = z
  .object({
    name: nameField,
    description: descriptionField.nullable(),
    status: projectStatusSchema,
  })
  .partial();
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const createTaskSchema = z.object({
  projectId: z.string().min(1),
  title: titleField,
  description: descriptionField.optional(),
  status: taskStatusSchema.optional(),
  priority: prioritySchema.optional(),
  parentId: z.string().nullable().optional(),
  labelIds: z.array(z.string()).optional(),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z
  .object({
    title: titleField,
    description: descriptionField.nullable(),
    status: taskStatusSchema,
    priority: prioritySchema,
    parentId: z.string().nullable(),
    position: z.number(),
    labelIds: z.array(z.string()),
  })
  .partial();
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

/** Bulk task update: items are applied in order inside ONE transaction —
 *  all-or-nothing. Each item is a taskId plus the same fields as updateTask. */
export const bulkUpdateTasksSchema = z.object({
  updates: z
    .array(z.object({ taskId: z.string().min(1), ...updateTaskSchema.shape }))
    .min(1)
    .max(100),
});
export type BulkUpdateTasksInput = z.infer<typeof bulkUpdateTasksSchema>;

/** Fields for one task in a bulk create (projectId comes from the batch). */
const bulkCreateTaskFields = z.object({
  title: titleField,
  description: descriptionField.optional(),
  status: taskStatusSchema.optional(),
  priority: prioritySchema.optional(),
  labelIds: z.array(z.string()).optional(),
});

/** Bulk task create: one project, many tasks, each optionally with nested
 *  subtasks (one level). Applied in ONE transaction — all-or-nothing. */
export const bulkCreateTasksSchema = z.object({
  projectId: z.string().min(1),
  tasks: z
    .array(
      bulkCreateTaskFields.extend({
        subtasks: z.array(bulkCreateTaskFields).optional(),
      }),
    )
    .min(1)
    .max(100),
});
export type BulkCreateTasksInput = z.infer<typeof bulkCreateTasksSchema>;

/** Move/reorder a task: change status and/or drop it at a position. */
export const moveTaskSchema = z.object({
  status: taskStatusSchema.optional(),
  /** Explicit sort key; if omitted the task is appended to the target column. */
  position: z.number().optional(),
});
export type MoveTaskInput = z.infer<typeof moveTaskSchema>;

export const createLabelSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: hexColorSchema.optional(),
});
export type CreateLabelInput = z.infer<typeof createLabelSchema>;

export const updateLabelSchema = z
  .object({
    name: z.string().trim().min(1).max(50),
    color: hexColorSchema,
  })
  .partial();
export type UpdateLabelInput = z.infer<typeof updateLabelSchema>;

/** Filters accepted by list/search task queries. */
export const taskQuerySchema = z.object({
  projectId: z.string().optional(),
  status: taskStatusSchema.optional(),
  priority: prioritySchema.optional(),
  /** Filter by parent. Use "root" to return only top-level tasks. */
  parentId: z.union([z.string(), z.literal("root")]).optional(),
  labelId: z.string().optional(),
  /** Filter by label name (case-insensitive); convenience for labelId. */
  label: z.string().optional(),
  /** Free-text match over title + description. */
  q: z.string().optional(),
  limit: z.number().int().positive().max(500).optional(),
});
export type TaskQuery = z.infer<typeof taskQuerySchema>;
