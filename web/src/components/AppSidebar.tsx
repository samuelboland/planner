import { LayoutGrid, Plus } from "lucide-react";
import type { Project } from "@shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./ThemeToggle";

/**
 * Sidebar contents, used in two shells:
 *  - desktop: a fixed left rail (>= md)
 *  - mobile: inside a slide-in drawer
 * `onNavigate` lets the mobile drawer close itself after a selection.
 */
export function AppSidebar({
  projects,
  selectedId,
  onSelect,
  onNewProject,
  includeArchived,
  onToggleArchived,
  loading,
  onNavigate,
}: {
  projects: Project[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNewProject: () => void;
  includeArchived: boolean;
  onToggleArchived: (value: boolean) => void;
  loading: boolean;
  onNavigate?: () => void;
}) {
  const select = (id: string) => {
    onSelect(id);
    onNavigate?.();
  };

  return (
    <div className="flex h-full w-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center justify-between gap-2 p-4">
        <div className="flex items-center gap-2 font-semibold">
          <LayoutGrid className="size-5" />
          Planner
        </div>
        <ThemeToggle />
      </div>
      <Separator />
      <div className="flex items-center justify-between px-4 py-2">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Projects
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          onClick={() => {
            onNewProject();
            onNavigate?.();
          }}
          aria-label="New project"
        >
          <Plus />
        </Button>
      </div>
      <ScrollArea className="flex-1">
        <div className="flex flex-col gap-0.5 px-2 pb-2">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => select(p.id)}
              className={cn(
                "flex min-h-10 items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors",
                p.id === selectedId
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "hover:bg-sidebar-accent/50",
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">{p.name}</span>
                {p.status === "archived" && (
                  <span className="shrink-0 text-xs text-muted-foreground">·arch</span>
                )}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {p.openTaskCount}
              </span>
            </button>
          ))}
          {projects.length === 0 && !loading && (
            <p className="px-3 py-4 text-sm text-muted-foreground">No projects yet.</p>
          )}
        </div>
      </ScrollArea>
      <Separator />
      <div className="flex items-center gap-2 p-3">
        <Checkbox
          id="show-archived"
          checked={includeArchived}
          onCheckedChange={(c) => onToggleArchived(c === true)}
        />
        <Label htmlFor="show-archived" className="text-xs text-muted-foreground">
          Show archived
        </Label>
      </div>
    </div>
  );
}
