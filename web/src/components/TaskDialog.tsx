import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  PRIORITIES,
  type Label as LabelType,
  type Priority,
  type Task,
  type TaskStatus,
  TASK_STATUSES,
} from "@shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  useCreateLabel,
  useCreateTask,
  useDeleteTask,
  useUpdateTask,
} from "@/lib/hooks";
import { PRIORITY_DOT, PRIORITY_LABEL, readableOn, statusLabel } from "@/lib/meta";
import { cn } from "@/lib/utils";

export function TaskDialog({
  open,
  onOpenChange,
  projectId,
  task,
  defaultStatus = "backlog",
  subtasks,
  labels,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  task?: Task | null;
  defaultStatus?: TaskStatus;
  subtasks: Task[];
  labels: LabelType[];
}) {
  const editing = !!task;
  const isTopLevel = !task || task.parentId === null;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<TaskStatus>(defaultStatus);
  const [priority, setPriority] = useState<Priority>("none");
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const [newSubtask, setNewSubtask] = useState("");
  const [newLabel, setNewLabel] = useState("");

  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const createLabel = useCreateLabel();

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? "");
    setDescription(task?.description ?? "");
    setStatus(task?.status ?? defaultStatus);
    setPriority(task?.priority ?? "none");
    setLabelIds(task?.labels.map((l) => l.id) ?? []);
    setNewSubtask("");
    setNewLabel("");
  }, [open, task, defaultStatus]);

  const toggleLabel = (id: string) =>
    setLabelIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const submit = async () => {
    if (!title.trim()) return;
    if (editing && task) {
      await updateTask.mutateAsync({
        id: task.id,
        input: {
          title: title.trim(),
          description: description.trim() || null,
          status,
          priority,
          labelIds,
        },
      });
    } else {
      await createTask.mutateAsync({
        projectId,
        title: title.trim(),
        description: description.trim() || undefined,
        status,
        priority,
        labelIds,
      });
    }
    onOpenChange(false);
  };

  const addSubtask = async () => {
    if (!newSubtask.trim() || !task) return;
    await createTask.mutateAsync({
      projectId,
      parentId: task.id,
      title: newSubtask.trim(),
    });
    setNewSubtask("");
  };

  const addLabel = async () => {
    const name = newLabel.trim();
    if (!name) return;
    const created = await createLabel.mutateAsync({ name });
    setLabelIds((prev) => [...prev, created.id]);
    setNewLabel("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] gap-0 overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit task" : "New task"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Update this task, its labels, and subtasks."
              : "Add a task to this project."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="task-title">Title</Label>
            <Input
              id="task-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What needs to be done?"
              // biome-ignore lint/a11y/noAutofocus: dialog primary field
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="task-desc">Description</Label>
            <Textarea
              id="task-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional details"
              rows={3}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {TASK_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {statusLabel(s)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Priority</Label>
              <Select
                value={priority}
                onValueChange={(v) => setPriority(v as Priority)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {PRIORITIES.map((p) => (
                      <SelectItem key={p} value={p}>
                        <span className="flex items-center gap-2">
                          <span className={cn("size-2 rounded-full", PRIORITY_DOT[p])} />
                          {PRIORITY_LABEL[p]}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Labels</Label>
            <div className="flex flex-wrap gap-1.5">
              {labels.length === 0 && (
                <span className="text-sm text-muted-foreground">
                  No labels yet — create one below.
                </span>
              )}
              {labels.map((l) => {
                const active = labelIds.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => toggleLabel(l.id)}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-xs font-medium transition-opacity",
                      active ? "opacity-100" : "opacity-40 hover:opacity-70",
                    )}
                    style={{ backgroundColor: l.color, color: readableOn(l.color) }}
                  >
                    {l.name}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <Input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="New label name"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void addLabel();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => void addLabel()}
                disabled={!newLabel.trim()}
                aria-label="Add label"
              >
                <Plus />
              </Button>
            </div>
          </div>

          {editing && isTopLevel && (
            <>
              <Separator />
              <div className="flex flex-col gap-2">
                <Label>
                  Subtasks{" "}
                  {subtasks.length > 0 && (
                    <span className="text-muted-foreground">
                      ({subtasks.filter((s) => s.status === "done").length}/
                      {subtasks.length})
                    </span>
                  )}
                </Label>
                <div className="flex flex-col gap-1.5">
                  {subtasks.map((s) => {
                    const checked = s.status === "done" || s.status === "cancelled";
                    return (
                      <div
                        key={s.id}
                        className="flex items-center gap-2 rounded-md border px-2 py-1.5"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(c) =>
                            updateTask.mutate({
                              id: s.id,
                              input: { status: c ? "done" : "todo" },
                            })
                          }
                        />
                        <span
                          className={cn(
                            "flex-1 text-sm",
                            checked && "text-muted-foreground line-through",
                          )}
                        >
                          {s.title}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          onClick={() => deleteTask.mutate(s.id)}
                          aria-label="Delete subtask"
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <Input
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    placeholder="Add a subtask"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void addSubtask();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => void addSubtask()}
                    disabled={!newSubtask.trim()}
                    aria-label="Add subtask"
                  >
                    <Plus />
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>

        <DialogFooter className="mt-2">
          {editing && task && (
            <Button
              variant="destructive"
              className="mr-auto"
              onClick={async () => {
                await deleteTask.mutateAsync(task.id);
                onOpenChange(false);
              }}
            >
              <Trash2 />
              Delete
            </Button>
          )}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!title.trim()}>
            {editing ? "Save" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LabelChip({ label }: { label: LabelType }) {
  return (
    <Badge
      variant="secondary"
      className="border-0 px-2 py-0 text-[11px] font-medium"
      style={{ backgroundColor: label.color, color: readableOn(label.color) }}
    >
      {label.name}
    </Badge>
  );
}
