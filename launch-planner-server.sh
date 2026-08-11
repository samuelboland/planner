#!/bin/bash
# Launched by launchd (io.samc.planner.plist) to run the Planner server at
# login/boot. Uses absolute paths since launchd does not source shell rc
# files, so asdf shims and PATH additions aren't available otherwise.
set -euo pipefail

REPO_DIR="/Users/sam.boland/src/planner"
NODE_BIN="/Users/sam.boland/.asdf/installs/nodejs/22.13.1/bin"

export PATH="$NODE_BIN:$PATH"
export NODE_ENV=production

cd "$REPO_DIR"
exec "$NODE_BIN/node" "$REPO_DIR/node_modules/.bin/tsx" server/index.ts
