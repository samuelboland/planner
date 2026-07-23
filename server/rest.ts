import * as Sentry from "@sentry/node";
import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { ZodError } from "zod";
import {
  bulkCreateTasksSchema,
  bulkUpdateTasksSchema,
  createLabelSchema,
  createProjectSchema,
  createTaskSchema,
  moveTaskSchema,
  taskQuerySchema,
  updateLabelSchema,
  updateProjectSchema,
  updateTaskSchema,
} from "../shared/index";
import * as repo from "./repository";
import { RepositoryError } from "./repository";

export const api: Router = Router();

api.get("/health", (_req, res) => {
  res.json({ ok: true });
});

// --- Projects --------------------------------------------------------------

api.get("/projects", (req, res) => {
  const includeArchived = req.query.includeArchived === "true";
  res.json(repo.listProjects({ includeArchived }));
});

api.post("/projects", (req, res) => {
  const input = createProjectSchema.parse(req.body);
  res.status(201).json(repo.createProject(input));
});

api.get("/projects/:id", (req, res) => {
  const project = repo.getProject(req.params.id);
  if (!project) throw new RepositoryError("not_found", "project not found");
  res.json(project);
});

api.patch("/projects/:id", (req, res) => {
  const input = updateProjectSchema.parse(req.body);
  res.json(repo.updateProject(req.params.id, input));
});

api.delete("/projects/:id", (req, res) => {
  repo.deleteProject(req.params.id);
  res.status(204).end();
});

api.get("/projects/:id/overview", (req, res) => {
  res.json(
    repo.getProjectOverview(req.params.id, {
      includeCompleted: req.query.includeCompleted === "true",
    }),
  );
});

api.get("/projects/:id/tasks", (req, res) => {
  if (!repo.getProject(req.params.id)) {
    throw new RepositoryError("not_found", "project not found");
  }
  res.json(repo.listTasks({ projectId: req.params.id }));
});

// --- Tasks -----------------------------------------------------------------

api.get("/tasks", (req, res) => {
  const query = taskQuerySchema.parse({
    projectId: req.query.projectId,
    status: req.query.status,
    priority: req.query.priority,
    parentId: req.query.parentId,
    labelId: req.query.labelId,
    label: req.query.label,
    q: req.query.q,
    limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
  });
  res.json(repo.listTasks(query));
});

api.post("/tasks", (req, res) => {
  const input = createTaskSchema.parse(req.body);
  res.status(201).json(repo.createTask(input));
});

// Bulk create (atomic, all-or-nothing), tasks with optional nested subtasks.
api.post("/tasks/bulk", (req, res) => {
  const input = bulkCreateTasksSchema.parse(req.body);
  res.status(201).json(repo.createTasksBulk(input));
});

// Bulk update (atomic, all-or-nothing). Must not be matched by /tasks/:id.
api.patch("/tasks", (req, res) => {
  const input = bulkUpdateTasksSchema.parse(req.body);
  res.json(repo.updateTasksBulk(input.updates));
});

api.get("/tasks/:id", (req, res) => {
  const task = repo.getTask(req.params.id);
  if (!task) throw new RepositoryError("not_found", "task not found");
  res.json(task);
});

api.get("/tasks/:id/subtasks", (req, res) => {
  if (!repo.getTask(req.params.id)) {
    throw new RepositoryError("not_found", "task not found");
  }
  res.json(repo.listTasks({ parentId: req.params.id }));
});

api.patch("/tasks/:id", (req, res) => {
  const input = updateTaskSchema.parse(req.body);
  res.json(repo.updateTask(req.params.id, input));
});

api.post("/tasks/:id/move", (req, res) => {
  const input = moveTaskSchema.parse(req.body);
  res.json(repo.moveTask(req.params.id, input));
});

api.delete("/tasks/:id", (req, res) => {
  repo.deleteTask(req.params.id);
  res.status(204).end();
});

// --- Labels ----------------------------------------------------------------

api.get("/labels", (_req, res) => {
  res.json(repo.listLabels());
});

api.post("/labels", (req, res) => {
  const input = createLabelSchema.parse(req.body);
  res.status(201).json(repo.createLabel(input));
});

api.patch("/labels/:id", (req, res) => {
  const input = updateLabelSchema.parse(req.body);
  res.json(repo.updateLabel(req.params.id, input));
});

api.delete("/labels/:id", (req, res) => {
  repo.deleteLabel(req.params.id);
  res.status(204).end();
});

// --- Error mapping ---------------------------------------------------------

const STATUS_BY_CODE: Record<RepositoryError["code"], number> = {
  not_found: 404,
  invalid: 400,
  conflict: 409,
};

// Express 4 forwards sync throws (incl. ZodError) here.
export function apiErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "validation_error",
      message: "Invalid request body",
      issues: err.issues,
    });
    return;
  }
  if (err instanceof RepositoryError) {
    res.status(STATUS_BY_CODE[err.code]).json({
      error: err.code,
      message: err.message,
    });
    return;
  }
  console.error("[api] unhandled error:", err);
  Sentry.captureException(err);
  res.status(500).json({ error: "internal_error", message: "Internal server error" });
}
