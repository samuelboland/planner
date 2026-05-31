import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import type {
  CreateLabelInput,
  CreateProjectInput,
  CreateTaskInput,
  MoveTaskInput,
  UpdateProjectInput,
  UpdateTaskInput,
} from "@shared";
import { api } from "./api";

const PROJECTS = ["projects"] as const;
const tasksKey = (projectId?: string) => ["tasks", projectId] as const;

// --- Queries (polled so the UI reflects changes made by agents via MCP) -----

export function useProjects(includeArchived = false) {
  return useQuery({
    queryKey: [...PROJECTS, { includeArchived }],
    queryFn: () => api.listProjects(includeArchived),
    refetchInterval: 5000,
  });
}

export function useProjectTasks(projectId: string | undefined) {
  return useQuery({
    queryKey: tasksKey(projectId),
    queryFn: () => api.listProjectTasks(projectId!),
    enabled: !!projectId,
    refetchInterval: 3000,
  });
}

export function useLabels() {
  return useQuery({ queryKey: ["labels"], queryFn: () => api.listLabels() });
}

// --- Mutations --------------------------------------------------------------

function useInvalidator() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["projects"] });
    qc.invalidateQueries({ queryKey: ["tasks"] });
    qc.invalidateQueries({ queryKey: ["labels"] });
  };
}

function onError(err: unknown) {
  toast.error(err instanceof Error ? err.message : "Something went wrong");
}

export function useCreateProject() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (input: CreateProjectInput) => api.createProject(input),
    onSuccess: () => {
      invalidate();
      toast.success("Project created");
    },
    onError,
  });
}

export function useUpdateProject() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (v: { id: string; input: UpdateProjectInput }) =>
      api.updateProject(v.id, v.input),
    onSuccess: () => invalidate(),
    onError,
  });
}

export function useDeleteProject() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (id: string) => api.deleteProject(id),
    onSuccess: () => {
      invalidate();
      toast.success("Project deleted");
    },
    onError,
  });
}

export function useCreateTask() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (input: CreateTaskInput) => api.createTask(input),
    onSuccess: () => invalidate(),
    onError,
  });
}

export function useUpdateTask() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (v: { id: string; input: UpdateTaskInput }) =>
      api.updateTask(v.id, v.input),
    onSuccess: () => invalidate(),
    onError,
  });
}

export function useMoveTask() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (v: { id: string; input: MoveTaskInput }) =>
      api.moveTask(v.id, v.input),
    onSuccess: () => invalidate(),
    onError,
  });
}

export function useDeleteTask() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (id: string) => api.deleteTask(id),
    onSuccess: () => {
      invalidate();
      toast.success("Task deleted");
    },
    onError,
  });
}

export function useCreateLabel() {
  const invalidate = useInvalidator();
  return useMutation({
    mutationFn: (input: CreateLabelInput) => api.createLabel(input),
    onSuccess: () => invalidate(),
    onError,
  });
}
