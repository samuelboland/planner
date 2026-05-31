import { Plus } from "lucide-react";
import { useMemo } from "react";
import type { Task, TaskStatus } from "@shared";
import { Button } from "@/components/ui/button";
import { useDeleteTask, useMoveTask } from "@/lib/hooks";
import { STATUS_ACCENT, STATUS_COLUMNS, statusLabel } from "@/lib/meta";
import { cn } from "@/lib/utils";
import { TaskCard } from "./TaskCard";

export function Board({
  tasks,
  onNewTask,
  onEditTask,
}: {
  tasks: Task[];
  onNewTask: (status: TaskStatus) => void;
  onEditTask: (task: Task) => void;
}) {
  const move = useMoveTask();
  const del = useDeleteTask();

  const columns = useMemo(() => {
    const grouped: Record<TaskStatus, Task[]> = {
      backlog: [],
      todo: [],
      in_progress: [],
      done: [],
      cancelled: [],
    };
    for (const t of tasks) {
      if (t.parentId === null) grouped[t.status].push(t);
    }
    for (const s of STATUS_COLUMNS) {
      grouped[s].sort((a, b) => a.position - b.position);
    }
    return grouped;
  }, [tasks]);

  return (
    <div className="flex h-full gap-4 overflow-x-auto p-4">
      {STATUS_COLUMNS.map((status) => {
        const items = columns[status];
        return (
          <section key={status} className="flex w-72 shrink-0 flex-col gap-2">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-sm font-medium">
                <span className={cn("size-2 rounded-full", STATUS_ACCENT[status])} />
                {statusLabel(status)}
                <span className="text-muted-foreground">{items.length}</span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="size-6 text-muted-foreground"
                onClick={() => onNewTask(status)}
                aria-label={`New task in ${statusLabel(status)}`}
              >
                <Plus />
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              {items.map((t) => (
                <TaskCard
                  key={t.id}
                  task={t}
                  onEdit={onEditTask}
                  onMove={(id, s) => move.mutate({ id, input: { status: s } })}
                  onDelete={(id) => del.mutate(id)}
                />
              ))}
              {items.length === 0 && (
                <button
                  type="button"
                  onClick={() => onNewTask(status)}
                  className="rounded-lg border border-dashed py-6 text-xs text-muted-foreground transition-colors hover:bg-accent/40"
                >
                  + Add task
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
