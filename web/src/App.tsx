import {
  Archive,
  ArchiveRestore,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Project, Task, TaskStatus } from "@shared";
import { AppSidebar } from "@/components/AppSidebar";
import { Board } from "@/components/Board";
import { ProjectDialog } from "@/components/ProjectDialog";
import { TaskDialog } from "@/components/TaskDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  useDeleteProject,
  useLabels,
  useProjects,
  useProjectTasks,
  useUpdateProject,
} from "@/lib/hooks";

export default function App() {
  const [includeArchived, setIncludeArchived] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [projectDialog, setProjectDialog] = useState<{
    open: boolean;
    project: Project | null;
  }>({ open: false, project: null });
  const [taskDialog, setTaskDialog] = useState<{
    open: boolean;
    task: Task | null;
    defaultStatus: TaskStatus;
  }>({ open: false, task: null, defaultStatus: "backlog" });

  const projectsQuery = useProjects(includeArchived);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const tasks = useProjectTasks(selectedId ?? undefined).data ?? [];
  const labels = useLabels().data ?? [];

  const updateProject = useUpdateProject();
  const deleteProject = useDeleteProject();

  useEffect(() => {
    if (projects.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!selectedId || !projects.some((p) => p.id === selectedId)) {
      setSelectedId(projects[0].id);
    }
  }, [projects, selectedId]);

  const selected = projects.find((p) => p.id === selectedId) ?? null;
  const editingSubtasks = taskDialog.task
    ? tasks.filter((t) => t.parentId === taskDialog.task!.id)
    : [];

  const openNewTask = (status: TaskStatus) =>
    setTaskDialog({ open: true, task: null, defaultStatus: status });
  const openEditTask = (task: Task) =>
    setTaskDialog({ open: true, task, defaultStatus: task.status });

  const archiveSelected = () => {
    if (!selected) return;
    updateProject.mutate({
      id: selected.id,
      input: { status: selected.status === "archived" ? "active" : "archived" },
    });
  };

  const deleteSelected = () => {
    if (!selected) return;
    if (
      !window.confirm(
        `Delete "${selected.name}" and all of its tasks? This cannot be undone.`,
      )
    )
      return;
    deleteProject.mutate(selected.id);
  };

  return (
    <div className="flex h-screen overflow-hidden">
      <AppSidebar
        projects={projects}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onNewProject={() => setProjectDialog({ open: true, project: null })}
        includeArchived={includeArchived}
        onToggleArchived={setIncludeArchived}
        loading={projectsQuery.isLoading}
      />

      <main className="flex flex-1 flex-col overflow-hidden">
        {selected ? (
          <>
            <header className="flex items-center justify-between gap-4 border-b px-5 py-3">
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold">
                  {selected.name}
                  {selected.status === "archived" && (
                    <span className="ml-2 align-middle text-sm font-normal text-muted-foreground">
                      archived
                    </span>
                  )}
                </h1>
                {selected.description && (
                  <p className="truncate text-sm text-muted-foreground">
                    {selected.description}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button onClick={() => openNewTask("backlog")}>
                  <Plus />
                  New task
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" aria-label="Project actions">
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={() =>
                        setProjectDialog({ open: true, project: selected })
                      }
                    >
                      <Pencil />
                      Edit project
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={archiveSelected}>
                      {selected.status === "archived" ? (
                        <>
                          <ArchiveRestore />
                          Unarchive
                        </>
                      ) : (
                        <>
                          <Archive />
                          Archive
                        </>
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={deleteSelected}>
                      <Trash2 />
                      Delete project
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </header>
            <div className="flex-1 overflow-hidden">
              <Board
                tasks={tasks}
                onNewTask={openNewTask}
                onEditTask={openEditTask}
              />
            </div>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <FolderPlus className="size-10 text-muted-foreground" />
            <div>
              <p className="font-medium">No project selected</p>
              <p className="text-sm text-muted-foreground">
                Create a project to start tracking tasks.
              </p>
            </div>
            <Button onClick={() => setProjectDialog({ open: true, project: null })}>
              <Plus />
              New project
            </Button>
          </div>
        )}
      </main>

      <ProjectDialog
        open={projectDialog.open}
        onOpenChange={(open) =>
          setProjectDialog((s) => ({ ...s, open }))
        }
        project={projectDialog.project}
      />

      {selectedId && (
        <TaskDialog
          open={taskDialog.open}
          onOpenChange={(open) => setTaskDialog((s) => ({ ...s, open }))}
          projectId={selectedId}
          task={taskDialog.task}
          defaultStatus={taskDialog.defaultStatus}
          subtasks={editingSubtasks}
          labels={labels}
        />
      )}
    </div>
  );
}
