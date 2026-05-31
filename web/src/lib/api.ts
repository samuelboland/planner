import type {
  CreateLabelInput,
  CreateProjectInput,
  CreateTaskInput,
  Label,
  MoveTaskInput,
  Project,
  Task,
  UpdateProjectInput,
  UpdateTaskInput,
} from "@shared";

const BASE = "/api";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.message) message = body.message;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const body = (data: unknown) => JSON.stringify(data);

export const api = {
  listProjects: (includeArchived = false) =>
    req<Project[]>(`/projects?includeArchived=${includeArchived}`),
  createProject: (input: CreateProjectInput) =>
    req<Project>("/projects", { method: "POST", body: body(input) }),
  updateProject: (id: string, input: UpdateProjectInput) =>
    req<Project>(`/projects/${id}`, { method: "PATCH", body: body(input) }),
  deleteProject: (id: string) =>
    req<void>(`/projects/${id}`, { method: "DELETE" }),

  listProjectTasks: (projectId: string) =>
    req<Task[]>(`/projects/${projectId}/tasks`),
  createTask: (input: CreateTaskInput) =>
    req<Task>("/tasks", { method: "POST", body: body(input) }),
  updateTask: (id: string, input: UpdateTaskInput) =>
    req<Task>(`/tasks/${id}`, { method: "PATCH", body: body(input) }),
  moveTask: (id: string, input: MoveTaskInput) =>
    req<Task>(`/tasks/${id}/move`, { method: "POST", body: body(input) }),
  deleteTask: (id: string) => req<void>(`/tasks/${id}`, { method: "DELETE" }),

  listLabels: () => req<Label[]>("/labels"),
  createLabel: (input: CreateLabelInput) =>
    req<Label>("/labels", { method: "POST", body: body(input) }),
};
