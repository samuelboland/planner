/**
 * Seed the database with a small demo project so the UI/MCP have something to
 * show on first run. Idempotent: does nothing if any project already exists.
 *
 *   npm run seed
 */
import {
  createLabel,
  createProject,
  createTask,
  listProjects,
} from "./repository";

function main(): void {
  if (listProjects({ includeArchived: true }).length > 0) {
    console.log("Database already has projects — skipping seed.");
    return;
  }

  const bug = createLabel({ name: "bug", color: "#ef4444" });
  const feature = createLabel({ name: "feature", color: "#3b82f6" });
  const chore = createLabel({ name: "chore", color: "#64748b" });

  const project = createProject({
    name: "Planner",
    description: "Dogfooding Planner to build Planner.",
  });

  createTask({
    projectId: project.id,
    title: "Design the data model",
    status: "done",
    priority: "high",
    labelIds: [feature.id],
  });

  const api = createTask({
    projectId: project.id,
    title: "Build the REST + MCP API",
    description: "Repository layer shared by HTTP routes and MCP tools.",
    status: "in_progress",
    priority: "urgent",
    labelIds: [feature.id],
  });
  createTask({
    projectId: project.id,
    parentId: api.id,
    title: "Wire up Streamable HTTP transport",
    status: "done",
  });
  createTask({
    projectId: project.id,
    parentId: api.id,
    title: "Add stdio entrypoint",
    status: "in_progress",
  });

  createTask({
    projectId: project.id,
    title: "Build the Kanban board UI",
    status: "todo",
    priority: "medium",
    labelIds: [feature.id],
  });
  createTask({
    projectId: project.id,
    title: "Fix flaky drag ordering",
    status: "backlog",
    priority: "low",
    labelIds: [bug.id],
  });
  createTask({
    projectId: project.id,
    title: "Write the README",
    status: "backlog",
    priority: "none",
    labelIds: [chore.id],
  });

  console.log(`Seeded demo project ${project.id}.`);
}

main();
