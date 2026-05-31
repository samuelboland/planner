import { ListChecks, MoreHorizontal } from "lucide-react";
import type { Task, TaskStatus } from "@shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PRIORITY_DOT, PRIORITY_LABEL, STATUS_COLUMNS, statusLabel } from "@/lib/meta";
import { cn } from "@/lib/utils";
import { LabelChip } from "./TaskDialog";

export function TaskCard({
  task,
  onEdit,
  onMove,
  onDelete,
}: {
  task: Task;
  onEdit: (task: Task) => void;
  onMove: (id: string, status: TaskStatus) => void;
  onDelete: (id: string) => void;
}) {
  const muted = task.status === "done" || task.status === "cancelled";
  return (
    <Card
      onClick={() => onEdit(task)}
      className="cursor-pointer gap-2 rounded-lg p-3 shadow-xs transition-colors hover:border-ring/60 active:bg-accent/40"
    >
      <div className="flex items-start justify-between gap-1">
        <p
          className={cn(
            "py-0.5 text-sm font-medium leading-snug",
            muted && "text-muted-foreground line-through",
          )}
        >
          {task.title}
        </p>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
            <Button
              variant="ghost"
              size="icon"
              className="-mr-1.5 -mt-1 size-8 shrink-0 text-muted-foreground"
              aria-label="Task actions"
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuLabel>Move to</DropdownMenuLabel>
            <DropdownMenuGroup>
              {STATUS_COLUMNS.filter((s) => s !== task.status).map((s) => (
                <DropdownMenuItem key={s} onClick={() => onMove(task.id, s)}>
                  {statusLabel(s)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onEdit(task)}>Edit…</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(task.id)}>
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {task.description && (
        <p className="line-clamp-2 text-xs text-muted-foreground">
          {task.description}
        </p>
      )}

      {(task.priority !== "none" ||
        task.labels.length > 0 ||
        task.subtaskCount > 0) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {task.priority !== "none" && (
            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <span className={cn("size-2 rounded-full", PRIORITY_DOT[task.priority])} />
              {PRIORITY_LABEL[task.priority]}
            </span>
          )}
          {task.subtaskCount > 0 && (
            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <ListChecks className="size-3.5" />
              {task.completedSubtaskCount}/{task.subtaskCount}
            </span>
          )}
          {task.labels.map((l) => (
            <LabelChip key={l.id} label={l} />
          ))}
        </div>
      )}
    </Card>
  );
}
