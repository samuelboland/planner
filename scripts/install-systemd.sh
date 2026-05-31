#!/usr/bin/env bash
#
# Install + enable the planner systemd service (tailnet-only, binds <tailscale-ip>:8788).
# Run on the VPS (<hostname>). Needs sudo. Designed to be run as a single command —
# no copy-pasting multiple blocks (mobile/Termux friendly):
#
#     bash ~/src/planner/scripts/install-systemd.sh
#
# Idempotent: re-running rewrites the unit and restarts the service.
set -euo pipefail

SERVICE=planner
PORT=8788
HOST_IP=<tailscale-ip>
REPO=~/src/planner
DB="$REPO/data/planner.db"
USER_NAME=<user>
NODE_BIN="$(command -v node || echo /usr/bin/node)"
TSX="$REPO/node_modules/.bin/tsx"
UNIT=/etc/systemd/system/${SERVICE}.service

echo "▸ planner systemd installer"
echo "  unit : $UNIT"
echo "  bind : ${HOST_IP}:${PORT}  (tailnet-only)"
echo "  node : $NODE_BIN"
echo "  tsx  : $TSX"
echo

if [ ! -x "$TSX" ]; then
  echo "ERROR: $TSX not found. Run 'npm install' in $REPO first." >&2
  exit 1
fi

# Free a stray non-systemd planner already holding the port (e.g. a manual test run).
if ss -tlnp 2>/dev/null | grep -q ":${PORT} "; then
  if ! systemctl is-active --quiet "${SERVICE}.service" 2>/dev/null; then
    echo "▸ Port ${PORT} is held by a non-systemd process; stopping it so systemd can take over."
    pkill -f "tsx server/index.ts" 2>/dev/null || true
    sleep 1
  fi
fi

echo "▸ Building the web app (dist/) ..."
( cd "$REPO" && npm run build )

echo "▸ Writing $UNIT ..."
sudo tee "$UNIT" >/dev/null <<EOF
[Unit]
Description=planner (project manager, tailnet-only)
After=network-online.target tailscaled.service
Wants=network-online.target

[Service]
Type=simple
User=${USER_NAME}
WorkingDirectory=${REPO}
Environment=NODE_ENV=production
Environment=HOST=${HOST_IP}
Environment=PORT=${PORT}
Environment=PLANNER_DB=${DB}
ExecStart=${NODE_BIN} ${TSX} ${REPO}/server/index.ts
Restart=on-failure
RestartSec=2

[Install]
WantedBy=multi-user.target
EOF

echo "▸ Reloading systemd and enabling the service ..."
sudo systemctl daemon-reload
sudo systemctl enable --now "${SERVICE}.service"
sudo systemctl restart "${SERVICE}.service"

echo "▸ Waiting for health ..."
ok=0
for _ in $(seq 1 20); do
  if curl -s -o /dev/null --max-time 3 -w '%{http_code}' "http://${HOST_IP}:${PORT}/api/health" | grep -q 200; then
    ok=1; break
  fi
  sleep 1
done

echo
if [ "$ok" = 1 ]; then
  echo "✅ planner.service is up:  http://${HOST_IP}:${PORT}  →  https://${SERVICE}.your-vps.example.com"
else
  echo "⚠️  Service did not report healthy in time. Check: journalctl -u ${SERVICE}.service -e"
fi
echo "   status : systemctl status ${SERVICE}.service"
echo "   logs   : journalctl -u ${SERVICE}.service -f"
