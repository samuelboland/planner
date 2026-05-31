import {
  type Priority,
  type TaskStatus,
  TASK_STATUSES,
  TASK_STATUS_META,
} from "@shared";

/** Board column order. */
export const STATUS_COLUMNS: TaskStatus[] = [...TASK_STATUSES];

export const statusLabel = (s: TaskStatus) => TASK_STATUS_META[s].label;

/** Accent dot for each status column header. */
export const STATUS_ACCENT: Record<TaskStatus, string> = {
  backlog: "bg-muted-foreground/40",
  todo: "bg-sky-500",
  in_progress: "bg-amber-500",
  done: "bg-emerald-500",
  cancelled: "bg-rose-500",
};

export const PRIORITY_DOT: Record<Priority, string> = {
  urgent: "bg-red-500",
  high: "bg-orange-500",
  medium: "bg-yellow-500",
  low: "bg-sky-500",
  none: "bg-muted-foreground/30",
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
  none: "None",
};

/** Readable text color for a label chip given its hex background. */
export function readableOn(hex: string): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "#000000" : "#ffffff";
}
