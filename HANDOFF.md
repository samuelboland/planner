# Planner — Handoff / Resume Document

**Last updated:** 2026-05-31
**Author:** Claude (Opus 4.8), working with Sam (owner@example.com)
**Purpose:** Complete state dump so work can resume from zero memory.

---

## 1. What this project is

A **lightweight project manager** usable by **both humans (web UI) and LLM agents (MCP)**,
sharing one SQLite store. Requested stack: TypeScript + Vite + shadcn/ui, plus an MCP
server so agents can drive it.

**Repo location (THIS box):** `~/src/planner`
**GitHub:** `owner/planner` — **PRIVATE** — remote `git@github.com:owner/planner.git`

### Locked-in design decisions (user chose these via questions)
- **Storage:** SQLite file (`better-sqlite3`), shared by API server + MCP server. WAL mode.
- **MCP transport:** BOTH stdio (local agents) AND Streamable HTTP at `/mcp` (remote).
- **Granularity:** Projects → Tasks → Subtasks (ONE level deep) + status/priority/labels.

### Data model
- **Project:** id (`proj_xxx`), name, description, status (`active`|`archived`), timestamps, taskCount, openTaskCount.
- **Task:** id (`task_xxx`), projectId, parentId (null = top-level; one level only), title, description,
  status (`backlog`|`todo`|`in_progress`|`done`|`cancelled`), priority (`none`|`low`|`medium`|`high`|`urgent`),
  position (REAL, per-status-column sort key), labels[], subtaskCount, completedSubtaskCount, timestamps, completedAt.
- **Label:** id (`lbl_xxx`), name (UNIQUE), color (hex). Many-to-many via `task_labels`.
- **completedAt** is auto-derived: set when status→done/cancelled, cleared when reopened.

---

## 2. Architecture (3 layers, monorepo, NO pnpm workspaces — single package.json)

```
shared/          zod schemas + enums + types — ONE source of truth
  enums.ts       statuses, priorities, *_META ordering, LABEL_COLORS
  schemas.ts     entity + input DTO zod schemas (create/update/move/query)
  index.ts       re-exports both
server/
  db.ts          better-sqlite3 open (WAL, busy_timeout, FK ON), schema DDL, resolveDbPath()
  ids.ts         nanoid prefixed id generators
  repository.ts  ALL core logic (projects/tasks/labels CRUD) — RepositoryError(code) pattern
  rest.ts        Express Router over repository + apiErrorHandler (zod/RepositoryError → HTTP codes)
  http.ts        createApp(): Express. /api + /mcp (STATEFUL StreamableHTTP, session map) + serves dist/
  index.ts       listen(port, host) entrypoint  ← binds HOST (see §5 security)
  seed.ts        idempotent demo project seeder
  mcp/
    tools.ts     registerPlannerTools() — 15 tools wrapping repository
    server.ts    buildMcpServer() — McpServer + instructions
    stdio.ts     stdio entrypoint (bin) — diagnostics to stderr ONLY (stdout = JSON-RPC)
web/
  src/
    main.tsx       React root + QueryClientProvider + Toaster
    App.tsx        layout: sidebar + board + dialogs, project archive/delete
    index.css      tailwind v4 + shadcn neutral theme tokens (dark default)
    lib/
      api.ts       fetch wrapper hitting /api
      hooks.ts     TanStack Query hooks — POLLING (projects 5s, tasks 3s) so agent edits show live
      meta.ts      UI metadata (status accents, priority dots, readableOn() contrast)
      utils.ts     cn()
    components/
      AppSidebar.tsx, Board.tsx, TaskCard.tsx, TaskDialog.tsx, ProjectDialog.tsx, ThemeToggle.tsx
      ui/          shadcn components (16 added)
index.html         Vite entry (loads /web/src/main.tsx, class="dark")
vite.config.ts     react + tailwindcss plugins; @ → web/src, @shared → shared/index.ts; proxy /api,/mcp → :8787
tsconfig.json      paths for @ and @shared (BOTH @shared and @shared/* needed)
components.json     shadcn config (new-york, neutral, css=web/src/index.css)
```

### Key technical facts discovered
- **better-sqlite3 12.10.0** builds & loads fine on node 24.15 (ABI 137). Verified.
- **MCP SDK is v1** (`@modelcontextprotocol/sdk@^1.12`). context7 surfaced v2 migration docs
  (`@modelcontextprotocol/express`, `z.object()` schemas) — **IGNORE those**, we use v1 API:
  `server.registerTool(name, {title,description,inputSchema: zodShape}, handler)`,
  `StreamableHTTPServerTransport`, `StdioServerTransport`, `isInitializeRequest`.
- HTTP MCP is **stateful**: transports kept in a `Map` keyed by `mcp-session-id` header;
  initialize creates session, GET=SSE stream, DELETE=end. (Rewrote from stateless after tsc error.)
- shadcn auto-added deps: `radix-ui`, `sonner`, `next-themes` (sonner.tsx imports next-themes useTheme — harmless, kept).
- Tailwind v4 via `@tailwindcss/vite` (no tailwind.config.js; tokens in index.css via @theme inline).

---

## 3. What WORKS (verified, not assumed)

- **Repository logic:** 25/25 checks passed (subtask nesting rejection, cross-project parent rejection,
  completedAt derivation, label uniqueness conflict, cascade delete, root filter, text search). One smoke-test
  assertion ("position increments") was a BAD TEST (positions are per-column) — code is correct.
- **REST:** create/list verified; 400 on validation error, 404 on missing, all correct.
- **MCP HTTP:** full handshake — initialize → session id → notifications/initialized (202) → tools/list
  (15 tools) → tools/call create_project/list_projects → error path returns isError:true. All verified.
- **MCP stdio:** initialize + tools/list + create_project verified via spawned child.
- **Web UI:** built (vite build OK, ~456kB JS), served, screenshotted via Playwright. Kanban board renders
  all 5 columns with seed data, priorities, labels, subtask counters (1/2). Task dialog opens with title/
  desc/status/priority/labels/subtasks all populated. Looks correct.
- **typecheck:** `npx tsc --noEmit` CLEAN.
- **Temp test files** (`server/_smoke.ts`, `_http_test.sh`, `_stdio_test.mjs`) were deleted before commit. Gone.

### The 15 MCP tools
list_projects, create_project, get_project, update_project, delete_project,
list_tasks, create_task, create_subtask, get_task, update_task, move_task, delete_task,
list_labels, create_label, set_task_labels

---

## 4. Git state

Branch workflow (user requirement): feature branch → `--no-ff` merge → main → push.
```
main:
  351014e Merge feat/web-ui: shadcn Kanban web UI
  803d890 feat(web): Vite + React + shadcn Kanban UI
  8d1c17b Merge feat/backend: SQLite repository, REST API, MCP server
  35a52e4 feat(backend): ...
  659dc8b chore: project scaffold
```
- `feat/backend` and `feat/web-ui` branches still exist locally (merged). Can delete or keep.
- **NOTE:** git history was rebuilt ONCE early on — first attempt committed before README.md existed
  and gh repo create failed. Cleaned up via `rm -rf .git` + fresh init. Current history is clean.
- `.gitignore` excludes node_modules, dist, data/, *.db, .playwright-mcp/, planner-*.png.

### UNCOMMITTED work right now (the deployment piece — see §5)
- `server/index.ts` — MODIFIED to bind HOST (default 127.0.0.1). NOT committed.
- These need a `feat/deploy` branch + commit + merge when resumed.

### In the OTHER repo (`~/src/homelab`, separate git repo):
- `VpsTraefik/config/dynamic/planner.yml` — CREATED (Traefik route). NOT committed.
- `VpsTraefik/README.md` — MODIFIED (added planner row to service table). NOT committed.
- These belong to the homelab repo and must be committed there separately.

---

## 5. DEPLOYMENT — the in-progress task (CRITICAL CONTEXT)

User wants planner: (a) registered as a subdomain of `your-vps.example.com`, (b) bound to **Tailscale only**,
**NO public internet access**. Pattern to follow: `~/src/homelab/VpsTraefik`.

### MAJOR DISCOVERY: this box IS the VPS
- hostname `<hostname>`, Tailscale IP **`<tailscale-ip>`**, `traefik-vps` container running here 5 weeks.
- So deployment is LOCAL, not remote. The app runs here directly.

### How VpsTraefik works (learned from reading its files)
- Standalone Traefik container (`traefik-vps`), `network_mode: host`, handles `*.your-vps.example.com`.
- **Wildcard Let's Encrypt cert** for `*.your-vps.example.com` via Cloudflare DNS challenge. Already issued.
- **File provider** watches `config/dynamic/*.yml` — drop a file in, route is live, NO restart.
- DNS: `*.vps A <tailscale-ip> DNS only` wildcard in Cloudflare already exists → covers planner.your-vps.example.com.
- Only tailnet devices can reach `<tailscale-ip>`, so services are private despite public DNS+cert.
- **Backends bind to the Tailscale IP** (`<tailscale-ip>:<port>`), NOT loopback, so host-networked
  Traefik can reach them. Every existing service follows this (img-host:8090, lumiverse:7860, etc.).

### Security model (THE WHOLE POINT)
- Services bind to `<tailscale-ip>` (Tailscale interface) → unreachable from public internet.
- My earlier `npm start` test MISTAKENLY bound `*:8787` (ALL interfaces, incl public). I KILLED it
  (pkill, confirmed dead, exit 143). Nothing of mine is currently exposed. This must not recur —
  hence the HOST bind change.

### PORT DECISION
- planner's default PORT is 8787 — but **8787 is ALREADY taken** by ai-writer (`writer.your-vps.example.com`).
- Chose **8788** (verified FREE, along with 8789/8790). planner.yml points Traefik → `<tailscale-ip>:8788`.

### Done so far for deploy
1. `server/index.ts` binds `process.env.HOST ?? "127.0.0.1"` (safe default; never 0.0.0.0 by accident).
   On the VPS, run with `HOST=<tailscale-ip> PORT=8788`.
2. `VpsTraefik/config/dynamic/planner.yml` created → Host(`planner.your-vps.example.com`) → <tailscale-ip>:8788.
3. `VpsTraefik/README.md` service table updated.

### STILL TODO for deploy (resume here)
1. **Decide how planner is supervised.** Other node services here use **pm2** (`~/.local/bin/pm2`
   exists; `pm2 ls` was being checked when work stopped — need to see existing pm2 apps to match pattern).
   Likely: `pm2 start "npm start" --name planner` with env `HOST=<tailscale-ip> PORT=8788`, then `pm2 save`.
   OR build dist + serve via `tsx server/index.ts`. CONFIRM the box's convention first (check `pm2 jlist`).
2. **Production run** needs `npm run build` first (so dist/ exists; http.ts serves it). Then start server
   with HOST+PORT env. Verify: `curl -s http://<tailscale-ip>:8788/api/health`.
3. **Verify the route end-to-end:** `curl -s https://planner.your-vps.example.com/api/health` from a tailnet device.
4. **Decide PLANNER_DB location** for production (default is `<repo>/data/planner.db`; fine, but confirm
   it's not wiped. data/ is gitignored). Currently has a seeded demo project from testing.
5. **MCP over the network:** agents would hit `https://planner.your-vps.example.com/mcp`. For local agents on this
   box, stdio via `npx tsx ~/src/planner/server/mcp/stdio.ts` with `PLANNER_DB` pointing at the
   same file. Document the `claude mcp add` command.
6. **Commit deploy work:** planner repo (`feat/deploy` → main), AND homelab repo separately.

---

## 6. The SKILL the user asked for (NOT STARTED — DO THIS)

User asked (verbatim intent): create a **system-level Claude skill** that explains:
- how VpsTraefik works,
- how to register a new service (drop a dynamic config file),
- how to bind a service to the Tailscale IP only.

**System-level = `~/.claude/skills/<name>/SKILL.md`** (user-level, applies across projects).
NOT the project `.claude/`. Suggested name: `vps-traefik` or `homelab-deploy`.

Skill should capture (all learned above):
- Box is the VPS (`<hostname>`, TS IP `<tailscale-ip>`). traefik-vps runs here, host networking.
- To add a service: create `~/src/homelab/VpsTraefik/config/dynamic/<name>.yml` with the
  router(Host rule)+service(loadBalancer url) shape; Traefik auto-reloads; pick a FREE port
  (check `ss -tln`); wildcard DNS + cert already cover `*.your-vps.example.com`.
- Bind services to `<tailscale-ip>:<port>` ONLY (never 0.0.0.0 / never public). This is what keeps
  them private — public DNS+cert exist but the IP is tailnet-only.
- Include the dynamic config template, the verification curl, and the "ports in use" list.
- Reference existing examples: img-host.yml (:8090), lumiverse.yml (:7860). Service table in README.
- Note the writer service squats :8787 so new services must avoid it.

A skill needs YAML frontmatter: `name`, `description` (when-to-trigger). Check the skill-creator skill
or existing skills under `~/.claude/skills/` for the exact format before writing.

---

## 7. Ports currently in use on this box (from `ss -tlnp`, for picking free ports)
```
<tailscale-ip>:8473  python3
<tailscale-ip>:3100  next-server
<tailscale-ip>:7860  bun (lumiverse)
<tailscale-ip>:8090  bun (img-host)
<tailscale-ip>:7070  next-server
<tailscale-ip>:7000  (st / sillytavern)
*:8787               ai-writer (writer.your-vps.example.com)  ← all-interfaces
8788, 8789, 8790     FREE
```

## 8. How to run locally (dev)
```
cd ~/src/planner
npm install              # done already; node_modules present
npm run seed             # optional demo data (idempotent) → data/planner.db
npm run dev              # API :8787 + Vite :5173 (proxies /api,/mcp)
# or production-style:
npm run build && HOST=127.0.0.1 PORT=8788 npm start
npm run mcp              # stdio MCP server
```

## 9. Outstanding / nice-to-haves not yet done
- README.md "filled in once complete" section (MCP wiring + deploy) is still a placeholder.
- No drag-and-drop on the board (move is via card "⋯" menu → status). Acceptable; could add dnd later.
- No tests committed (smoke tests were throwaway). Could add a real test suite.
- feat/backend, feat/web-ui local branches can be pruned.
- Project memory (`~/.claude/projects/.../memory/`) NOT yet written — should save project facts.
