import { z } from "zod";

/** Project lifecycle. */
export const PROJECT_STATUSES = ["active", "archived"] as const;
export const projectStatusSchema = z.enum(PROJECT_STATUSES);
export type ProjectStatus = z.infer<typeof projectStatusSchema>;

/** Task workflow states, in board column order. */
export const TASK_STATUSES = [
  "backlog",
  "todo",
  "in_progress",
  "done",
  "cancelled",
] as const;
export const taskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

/** Task priority, highest first. */
export const PRIORITIES = ["none", "low", "medium", "high", "urgent"] as const;
export const prioritySchema = z.enum(PRIORITIES);
export type Priority = z.infer<typeof prioritySchema>;

/** A status is "open" (work outstanding) unless it is done or cancelled. */
export const OPEN_TASK_STATUSES: readonly TaskStatus[] = [
  "backlog",
  "todo",
  "in_progress",
];

/** Statuses that mark a task as finished; used to derive `completedAt`. */
export const COMPLETED_TASK_STATUSES: readonly TaskStatus[] = [
  "done",
  "cancelled",
];

export const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; order: number }
> = {
  backlog: { label: "Backlog", order: 0 },
  todo: { label: "Todo", order: 1 },
  in_progress: { label: "In Progress", order: 2 },
  done: { label: "Done", order: 3 },
  cancelled: { label: "Cancelled", order: 4 },
};

/** Lower `order` = higher priority (sorts urgent first). */
export const PRIORITY_META: Record<Priority, { label: string; order: number }> =
  {
    urgent: { label: "Urgent", order: 0 },
    high: { label: "High", order: 1 },
    medium: { label: "Medium", order: 2 },
    low: { label: "Low", order: 3 },
    none: { label: "None", order: 4 },
  };

/** Default palette offered when creating labels without an explicit color. */
export const LABEL_COLORS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#64748b",
] as const;
