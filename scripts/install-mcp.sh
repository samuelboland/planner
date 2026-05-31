#!/usr/bin/env bash
#
# Register the Planner MCP server with Claude Code at USER (global) scope, so it
# is available in every project on this machine. Run as a single command
# (mobile/Termux friendly):
#
#     bash ~/src/planner/scripts/install-mcp.sh
#
# Re-running is safe: it removes any existing 'planner' entry first.
#
# Transport: stdio (a local agent spawns the server and talks over stdin/stdout).
# It points PLANNER_DB at the same SQLite file the web app / systemd service use,
# so agents and the UI share one store.
set -euo pipefail

NAME=planner
REPO=~/src/planner
DB="${PLANNER_DB:-$REPO/data/planner.db}"
TSX="$REPO/node_modules/.bin/tsx"
ENTRY="$REPO/server/mcp/stdio.ts"

if ! command -v claude >/dev/null 2>&1; then
  echo "ERROR: 'claude' CLI not found on PATH." >&2
  echo "       Install Claude Code, or register the server manually (see below)." >&2
  exit 1
fi
if [ ! -x "$TSX" ]; then
  echo "ERROR: $TSX not found. Run 'npm install' in $REPO first." >&2
  exit 1
fi

echo "▸ Registering MCP '$NAME' (user scope)"
echo "  entry : $ENTRY"
echo "  db    : $DB"
echo

# Remove a prior registration so this is idempotent (ignore if absent).
claude mcp remove --scope user "$NAME" >/dev/null 2>&1 || true

# --scope user  => global (all projects). -e sets the shared DB path.
claude mcp add "$NAME" \
  --scope user \
  -e "PLANNER_DB=$DB" \
  -- "$TSX" "$ENTRY"

echo
echo "✅ Registered. Verify with:  claude mcp list"
echo "   (look for '$NAME').  Restart any running Claude session to pick it up."
