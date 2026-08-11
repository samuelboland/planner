import type { DB } from "./db";
import { getDb } from "./db";
import { newLabelId, newProjectId, newTaskId } from "./ids";
import {
  COMPLETED_TASK_STATUSES,
  LABEL_COLORS,
  TASK_STATUSES,
  type BulkCreateTasksInput,
  type CreateLabelInput,
  type CreateProjectInput,
  type CreateTaskInput,
  type Label,
  type MoveTaskInput,
  type Priority,
  type Project,
  type Task,
  type TaskQuery,
  type TaskStatus,
  type UpdateLabelInput,
  type UpdateProjectInput,
  type UpdateTaskInput,
} from "../shared/index";

/** A failure the callers (REST / MCP) can translate into a status code. */
export class RepositoryError extends Error {
  constructor(
    public code: "not_found" | "invalid" | "conflict",
    message: string,
  ) {
    super(message);
    this.name = "RepositoryError";
  }
}

const notFound = (what: string, id: string) =>
  new RepositoryError("not_found", `${what} '${id}' not found`);

const nowIso = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Row shapes (snake_case, as stored)
// ---------------------------------------------------------------------------

interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  taskCount?: number;
  openTaskCount?: number;
}

interface TaskRow {
  id: string;
  project_id: string;
  parent_id: string | null;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  position: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface LabelRow {
  id: string;
  name: string;
  color: string;
}

// ---------------------------------------------------------------------------
// Hydration helpers
// ---------------------------------------------------------------------------

function mapLabel(row: LabelRow): Label {
  return { id: row.id, name: row.name, color: row.color };
}

function mapProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status as Project["status"],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    taskCount: row.taskCount ?? 0,
    openTaskCount: row.openTaskCount ?? 0,
  };
}

function labelsByTask(db: DB, taskIds: string[]): Map<string, Label[]> {
  const map = new Map<string, Label[]>();
  if (taskIds.length === 0) return map;
  const ph = taskIds.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT tl.task_id AS task_id, l.id, l.name, l.color
       FROM task_labels tl JOIN labels l ON l.id = tl.label_id
       WHERE tl.task_id IN (${ph})
       ORDER BY l.name`,
    )
    .all(...taskIds) as Array<LabelRow & { task_id: string }>;
  for (const r of rows) {
    const arr = map.get(r.task_id) ?? [];
    arr.push(mapLabel(r));
    map.set(r.task_id, arr);
  }
  return map;
}

function subtaskCounts(
  db: DB,
  parentIds: string[],
): Map<string, { total: number; completed: number }> {
  const map = new Map<string, { total: number; completed: number }>();
  if (parentIds.length === 0) return map;
  const ph = parentIds.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT parent_id AS parent_id,
              COUNT(*) AS total,
              SUM(CASE WHEN status IN ('done','cancelled') THEN 1 ELSE 0 END) AS completed
       FROM tasks WHERE parent_id IN (${ph}) GROUP BY parent_id`,
    )
    .all(...parentIds) as Array<{
    parent_id: string;
    total: number;
    completed: number;
  }>;
  for (const r of rows) {
    map.set(r.parent_id, { total: r.total, completed: r.completed });
  }
  return map;
}

function hydrateTasks(db: DB, rows: TaskRow[]): Task[] {
  const ids = rows.map((r) => r.id);
  const labels = labelsByTask(db, ids);
  const counts = subtaskCounts(db, ids);
  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    parentId: r.parent_id,
    title: r.title,
    description: r.description,
    status: r.status as TaskStatus,
    priority: r.priority as Priority,
    position: r.position,
    labels: labels.get(r.id) ?? [],
    subtaskCount: counts.get(r.id)?.total ?? 0,
    completedSubtaskCount: counts.get(r.id)?.completed ?? 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    completedAt: r.completed_at,
  }));
}

// ---------------------------------------------------------------------------
// Internal raw getters
// ---------------------------------------------------------------------------

function projectRow(db: DB, id: string): ProjectRow | undefined {
  return db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS taskCount,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id
           AND t.status IN ('backlog','todo','in_progress')) AS openTaskCount
       FROM projects p WHERE p.id = ?`,
    )
    .get(id) as ProjectRow | undefined;
}

function taskRow(db: DB, id: string): TaskRow | undefined {
  return db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(id) as
    | TaskRow
    | undefined;
}

/** Next sort key at the end of a (project, status, parent) column. */
function nextPosition(
  db: DB,
  projectId: string,
  status: TaskStatus,
  parentId: string | null,
): number {
  const where =
    parentId === null
      ? `project_id = ? AND status = ? AND parent_id IS NULL`
      : `project_id = ? AND status = ? AND parent_id = ?`;
  const params =
    parentId === null ? [projectId, status] : [projectId, status, parentId];
  const row = db
    .prepare(`SELECT COALESCE(MAX(position), 0) + 1 AS pos FROM tasks WHERE ${where}`)
    .get(...params) as { pos: number };
  return row.pos;
}

function deriveCompletedAt(
  status: TaskStatus,
  existing: string | null,
): string | null {
  if (COMPLETED_TASK_STATUSES.includes(status)) return existing ?? nowIso();
  return null;
}

function assertLabelsExist(db: DB, labelIds: string[]): void {
  if (labelIds.length === 0) return;
  const ph = labelIds.map(() => "?").join(",");
  const rows = db
    .prepare(`SELECT id FROM labels WHERE id IN (${ph})`)
    .all(...labelIds) as Array<{ id: string }>;
  const found = new Set(rows.map((r) => r.id));
  const missing = labelIds.find((id) => !found.has(id));
  if (missing) throw new RepositoryError("invalid", `label '${missing}' not found`);
}

function setTaskLabels(db: DB, taskId: string, labelIds: string[]): void {
  const unique = [...new Set(labelIds)];
  assertLabelsExist(db, unique);
  db.prepare(`DELETE FROM task_labels WHERE task_id = ?`).run(taskId);
  const insert = db.prepare(
    `INSERT INTO task_labels (task_id, label_id) VALUES (?, ?)`,
  );
  for (const id of unique) insert.run(taskId, id);
}

// ===========================================================================
// Projects
// ===========================================================================

export function listProjects(opts?: { includeArchived?: boolean }): Project[] {
  const db = getDb();
  const where = opts?.includeArchived ? "" : `WHERE p.status = 'active'`;
  const rows = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS taskCount,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id
           AND t.status IN ('backlog','todo','in_progress')) AS openTaskCount
       FROM projects p
       ${where}
       ORDER BY CASE p.status WHEN 'active' THEN 0 ELSE 1 END, p.updated_at DESC`,
    )
    .all() as ProjectRow[];
  return rows.map(mapProject);
}

export function getProject(id: string): Project | null {
  const row = projectRow(getDb(), id);
  return row ? mapProject(row) : null;
}

export function createProject(input: CreateProjectInput): Project {
  const db = getDb();
  const id = newProjectId();
  const now = nowIso();
  db.prepare(
    `INSERT INTO projects (id, name, description, status, created_at, updated_at)
     VALUES (?, ?, ?, 'active', ?, ?)`,
  ).run(id, input.name, input.description ?? null, now, now);
  return mapProject(projectRow(db, id)!);
}

export function updateProject(
  id: string,
  input: UpdateProjectInput,
): Project {
  const db = getDb();
  const existing = projectRow(db, id);
  if (!existing) throw notFound("project", id);

  const sets: string[] = [];
  const params: unknown[] = [];
  if (input.name !== undefined) {
    sets.push("name = ?");
    params.push(input.name);
  }
  if (input.description !== undefined) {
    sets.push("description = ?");
    params.push(input.description);
  }
  if (input.status !== undefined) {
    sets.push("status = ?");
    params.push(input.status);
  }
  sets.push("updated_at = ?");
  params.push(nowIso());
  params.push(id);

  db.prepare(`UPDATE projects SET ${sets.join(", ")} WHERE id = ?`).run(
    ...params,
  );
  return mapProject(projectRow(db, id)!);
}

// --- Whole-project overview ------------------------------------------------

/** A top-level task with its subtasks attached. A hoisted orphan (open subtask
 *  of a hidden completed parent) also appears as a card, with parentId set. */
export interface OverviewCard extends Task {
  subtasks: Task[];
}

/** A board column: its cards, or — for done/cancelled when completed tasks are
 *  excluded — just the number of top-level tasks hidden from view. */
export type OverviewColumn = OverviewCard[] | { count: number };

export interface ProjectOverview {
  project: Project;
  board: Record<TaskStatus, OverviewColumn>;
}

/** One-call board view: every task of a project grouped by status column (in
 *  position order) with subtasks nested under their parent. Unless
 *  includeCompleted is set, the done/cancelled columns collapse to a count and
 *  any OPEN subtask of a completed parent is hoisted into its own status
 *  column (so no outstanding work is ever hidden). */
export function getProjectOverview(
  projectId: string,
  opts?: { includeCompleted?: boolean },
): ProjectOverview {
  const project = getProject(projectId);
  if (!project) throw notFound("project", projectId);
  const includeCompleted = opts?.includeCompleted ?? false;

  const all = listTasks({ projectId });
  const subtasksByParent = new Map<string, Task[]>();
  for (const t of all) {
    if (t.parentId === null) continue;
    const arr = subtasksByParent.get(t.parentId) ?? [];
    arr.push(t);
    subtasksByParent.set(t.parentId, arr);
  }

  const board = {} as Record<TaskStatus, OverviewColumn>;
  for (const status of TASK_STATUSES) {
    const cards = all
      .filter((t) => t.parentId === null && t.status === status)
      .map((t) => ({ ...t, subtasks: subtasksByParent.get(t.id) ?? [] }));
    board[status] =
      !includeCompleted && COMPLETED_TASK_STATUSES.includes(status)
        ? { count: cards.length }
        : cards;
  }

  if (!includeCompleted) {
    const byId = new Map(all.map((t) => [t.id, t]));
    for (const t of all) {
      if (t.parentId === null) continue;
      if (COMPLETED_TASK_STATUSES.includes(t.status)) continue;
      const parent = byId.get(t.parentId);
      if (parent && COMPLETED_TASK_STATUSES.includes(parent.status)) {
        (board[t.status] as OverviewCard[]).push({ ...t, subtasks: [] });
      }
    }
  }

  return { project, board };
}

export function deleteProject(id: string): void {
  const db = getDb();
  const info = db.prepare(`DELETE FROM projects WHERE id = ?`).run(id);
  if (info.changes === 0) throw notFound("project", id);
}

// ===========================================================================
// Tasks
// ===========================================================================

export function listTasks(query: TaskQuery = {}): Task[] {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];

  if (query.projectId) {
    where.push("project_id = ?");
    params.push(query.projectId);
  }
  if (query.status) {
    where.push("status = ?");
    params.push(query.status);
  }
  if (query.priority) {
    where.push("priority = ?");
    params.push(query.priority);
  }
  if (query.parentId === "root") {
    where.push("parent_id IS NULL");
  } else if (query.parentId !== undefined) {
    where.push("parent_id = ?");
    params.push(query.parentId);
  }
  if (query.labelId) {
    where.push(
      "id IN (SELECT task_id FROM task_labels WHERE label_id = ?)",
    );
    params.push(query.labelId);
  }
  if (query.label) {
    where.push(
      "id IN (SELECT tl.task_id FROM task_labels tl JOIN labels l ON l.id = tl.label_id WHERE LOWER(l.name) = LOWER(?))",
    );
    params.push(query.label);
  }
  if (query.q) {
    where.push("(title LIKE ? OR description LIKE ?)");
    const like = `%${query.q}%`;
    params.push(like, like);
  }

  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  let limitClause = "";
  if (query.limit) {
    limitClause = "LIMIT ?";
    params.push(query.limit);
  }
  const rows = db
    .prepare(`SELECT * FROM tasks ${clause} ORDER BY position ASC, created_at ASC ${limitClause}`)
    .all(...params) as TaskRow[];
  return hydrateTasks(db, rows);
}

export function getTask(id: string): Task | null {
  const db = getDb();
  const row = taskRow(db, id);
  return row ? hydrateTasks(db, [row])[0] : null;
}

export function createTask(input: CreateTaskInput): Task {
  const db = getDb();

  const create = db.transaction((data: CreateTaskInput): string => {
    if (!projectRow(db, data.projectId)) {
      throw notFound("project", data.projectId);
    }
    const parentId = data.parentId ?? null;
    if (parentId !== null) {
      const parent = taskRow(db, parentId);
      if (!parent) throw new RepositoryError("invalid", `parent task '${parentId}' not found`);
      if (parent.project_id !== data.projectId) {
        throw new RepositoryError("invalid", "parent task belongs to a different project");
      }
      if (parent.parent_id !== null) {
        throw new RepositoryError("invalid", "subtasks cannot be nested more than one level deep");
      }
    }

    const status = (data.status ?? "backlog") as TaskStatus;
    const priority = (data.priority ?? "none") as Priority;
    const id = newTaskId();
    const now = nowIso();
    const position = nextPosition(db, data.projectId, status, parentId);
    const completedAt = deriveCompletedAt(status, null);

    db.prepare(
      `INSERT INTO tasks
        (id, project_id, parent_id, title, description, status, priority, position, created_at, updated_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      data.projectId,
      parentId,
      data.title,
      data.description ?? null,
      status,
      priority,
      position,
      now,
      now,
      completedAt,
    );

    if (data.labelIds && data.labelIds.length > 0) {
      setTaskLabels(db, id, data.labelIds);
    }
    return id;
  });

  const id = create(input);
  return getTask(id)!;
}

/** Create many tasks (each optionally with one level of subtasks) in a single
 *  project atomically: one transaction, all-or-nothing. Errors are re-thrown
 *  with the failing item's position/title. Returns the created top-level tasks
 *  with their subtasks attached, in input order. */
export function createTasksBulk(input: BulkCreateTasksInput): OverviewCard[] {
  const db = getDb();
  const total = input.tasks.reduce(
    (n, t) => n + 1 + (t.subtasks?.length ?? 0),
    0,
  );
  if (total > 100) {
    throw new RepositoryError(
      "invalid",
      `batch would create ${total} tasks (including subtasks); max 100 per call`,
    );
  }

  const apply = db.transaction(() =>
    input.tasks.map(({ subtasks, ...fields }, i) => {
      try {
        const parentId = createTask({ ...fields, projectId: input.projectId }).id;
        for (const sub of subtasks ?? []) {
          createTask({ ...sub, projectId: input.projectId, parentId });
        }
        return parentId;
      } catch (err) {
        if (err instanceof RepositoryError) {
          throw new RepositoryError(
            err.code,
            `item ${i + 1} of ${input.tasks.length} ('${fields.title}'): ${err.message} — no tasks were created`,
          );
        }
        throw err;
      }
    }),
  );

  // Re-fetch after the transaction so parents carry final subtask counts.
  return apply().map((id) => ({
    ...getTask(id)!,
    subtasks: listTasks({ parentId: id }),
  }));
}

export function updateTask(id: string, input: UpdateTaskInput): Task {
  const db = getDb();

  const apply = db.transaction((data: UpdateTaskInput) => {
    const existing = taskRow(db, id);
    if (!existing) throw notFound("task", id);

    const newStatus = (data.status ?? existing.status) as TaskStatus;
    let newParent = existing.parent_id;

    if (data.parentId !== undefined) {
      const target = data.parentId;
      if (target === null) {
        newParent = null;
      } else {
        if (target === id) {
          throw new RepositoryError("invalid", "a task cannot be its own parent");
        }
        const parent = taskRow(db, target);
        if (!parent) throw new RepositoryError("invalid", `parent task '${target}' not found`);
        if (parent.project_id !== existing.project_id) {
          throw new RepositoryError("invalid", "parent task belongs to a different project");
        }
        if (parent.parent_id !== null) {
          throw new RepositoryError("invalid", "subtasks cannot be nested more than one level deep");
        }
        const childCount = db
          .prepare(`SELECT COUNT(*) AS n FROM tasks WHERE parent_id = ?`)
          .get(id) as { n: number };
        if (childCount.n > 0) {
          throw new RepositoryError(
            "conflict",
            "cannot turn a task with subtasks into a subtask",
          );
        }
        newParent = target;
      }
    }

    const statusChanged = newStatus !== existing.status;
    const parentChanged = newParent !== existing.parent_id;
    let position = existing.position;
    if (data.position !== undefined) {
      position = data.position;
    } else if (statusChanged || parentChanged) {
      position = nextPosition(db, existing.project_id, newStatus, newParent);
    }

    const completedAt = deriveCompletedAt(newStatus, existing.completed_at);

    const sets: string[] = [];
    const params: unknown[] = [];
    if (data.title !== undefined) {
      sets.push("title = ?");
      params.push(data.title);
    }
    if (data.description !== undefined) {
      sets.push("description = ?");
      params.push(data.description);
    }
    if (data.priority !== undefined) {
      sets.push("priority = ?");
      params.push(data.priority);
    }
    sets.push("status = ?");
    params.push(newStatus);
    sets.push("parent_id = ?");
    params.push(newParent);
    sets.push("position = ?");
    params.push(position);
    sets.push("completed_at = ?");
    params.push(completedAt);
    sets.push("updated_at = ?");
    params.push(nowIso());
    params.push(id);

    db.prepare(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`).run(...params);

    if (data.labelIds !== undefined) {
      setTaskLabels(db, id, data.labelIds);
    }
  });

  apply(input);
  return getTask(id)!;
}

/** Apply many task updates atomically: one transaction, all-or-nothing. On
 *  failure the error is re-thrown with the failing item's position and id so
 *  callers can report exactly what stopped the batch. */
export function updateTasksBulk(
  items: Array<{ taskId: string } & UpdateTaskInput>,
): Task[] {
  const db = getDb();
  const apply = db.transaction(() =>
    items.map(({ taskId, ...rest }, i) => {
      try {
        return updateTask(taskId, rest);
      } catch (err) {
        if (err instanceof RepositoryError) {
          throw new RepositoryError(
            err.code,
            `item ${i + 1} of ${items.length} (${taskId}): ${err.message} — no changes were applied`,
          );
        }
        throw err;
      }
    }),
  );
  return apply();
}

export function moveTask(id: string, input: MoveTaskInput): Task {
  return updateTask(id, { status: input.status, position: input.position });
}

export function deleteTask(id: string): void {
  const db = getDb();
  const info = db.prepare(`DELETE FROM tasks WHERE id = ?`).run(id);
  if (info.changes === 0) throw notFound("task", id);
}

// ===========================================================================
// Labels
// ===========================================================================

export function listLabels(): Label[] {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM labels ORDER BY name`)
    .all() as LabelRow[];
  return rows.map(mapLabel);
}

export function createLabel(input: CreateLabelInput): Label {
  const db = getDb();
  const count = (db.prepare(`SELECT COUNT(*) AS n FROM labels`).get() as {
    n: number;
  }).n;
  const color = input.color ?? LABEL_COLORS[count % LABEL_COLORS.length];
  const id = newLabelId();
  try {
    db.prepare(`INSERT INTO labels (id, name, color) VALUES (?, ?, ?)`).run(
      id,
      input.name,
      color,
    );
  } catch (err) {
    if (String((err as { code?: string }).code).includes("CONSTRAINT")) {
      throw new RepositoryError("conflict", `a label named '${input.name}' already exists`);
    }
    throw err;
  }
  return { id, name: input.name, color };
}

export function updateLabel(id: string, input: UpdateLabelInput): Label {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM labels WHERE id = ?`).get(id) as
    | LabelRow
    | undefined;
  if (!existing) throw notFound("label", id);

  const sets: string[] = [];
  const params: unknown[] = [];
  if (input.name !== undefined) {
    sets.push("name = ?");
    params.push(input.name);
  }
  if (input.color !== undefined) {
    sets.push("color = ?");
    params.push(input.color);
  }
  if (sets.length === 0) return mapLabel(existing);
  params.push(id);
  try {
    db.prepare(`UPDATE labels SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  } catch (err) {
    if (String((err as { code?: string }).code).includes("CONSTRAINT")) {
      throw new RepositoryError("conflict", `a label named '${input.name}' already exists`);
    }
    throw err;
  }
  return mapLabel(db.prepare(`SELECT * FROM labels WHERE id = ?`).get(id) as LabelRow);
}

export function deleteLabel(id: string): void {
  const db = getDb();
  const info = db.prepare(`DELETE FROM labels WHERE id = ?`).run(id);
  if (info.changes === 0) throw notFound("label", id);
}
