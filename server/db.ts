import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");

/**
 * Resolve the SQLite file path. Defaults to <repo>/data/planner.db so the HTTP
 * server and the stdio MCP bin share one store regardless of their cwd.
 * Override with PLANNER_DB (absolute path recommended).
 */
export function resolveDbPath(): string {
  return process.env.PLANNER_DB ?? join(repoRoot, "data", "planner.db");
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'active',
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_id    TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  description  TEXT,
  status       TEXT NOT NULL DEFAULT 'backlog',
  priority     TEXT NOT NULL DEFAULT 'none',
  position     REAL NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS labels (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS task_labels (
  task_id  TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  label_id TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, label_id)
);

CREATE INDEX IF NOT EXISTS idx_tasks_project      ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_parent       ON tasks(parent_id);
CREATE INDEX IF NOT EXISTS idx_tasks_project_stat ON tasks(project_id, status);
CREATE INDEX IF NOT EXISTS idx_task_labels_task   ON task_labels(task_id);
CREATE INDEX IF NOT EXISTS idx_task_labels_label  ON task_labels(label_id);
`;

export type DB = Database.Database;

let singleton: DB | null = null;

/** Open (once per process) the shared SQLite database, configured for safe
 *  concurrent access between the HTTP server and the stdio MCP process. */
export function getDb(): DB {
  if (singleton) return singleton;

  const path = resolveDbPath();
  mkdirSync(dirname(path), { recursive: true });

  const db = new Database(path);
  // WAL lets readers and a writer coexist; busy_timeout makes the *other*
  // process wait instead of throwing SQLITE_BUSY mid-write.
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");
  db.pragma("synchronous = NORMAL");
  db.exec(SCHEMA);

  singleton = db;
  return db;
}
