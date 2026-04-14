#!/usr/bin/env bash
# 停止本平台上一次 dev/prod 占用的进程与 API 端口，再启动。
# 用法：在项目根目录 src/agent-framework 下执行，或由 npm run deploy / deploy:prod 调用。
#   ./scripts/deploy.sh dev   # 默认：开发（concurrently API + Vite）
#   ./scripts/deploy.sh prod  # 生产：build后 node dist/server/index.js

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

MODE="${1:-dev}"
API_PORT="${PORT:-8787}"

stop_port() {
  local port="$1"
  local pids
  pids="$(lsof -ti ":${port}" -sTCP:LISTEN 2>/dev/null || true)"
  if [[ -n "${pids}" ]]; then
    echo "Stopping listener(s) on port ${port}: ${pids}"
    # shellcheck disable=SC2086
    kill ${pids} 2>/dev/null || true
    sleep 0.4
    pids="$(lsof -ti ":${port}" -sTCP:LISTEN 2>/dev/null || true)"
    if [[ -n "${pids}" ]]; then
      echo "Force killing still listening on ${port}: ${pids}"
      # shellcheck disable=SC2086
      kill -9 ${pids} 2>/dev/null || true
      sleep 0.2
    fi
  fi
}

stop_dev_children() {
  #来自上一次 npm run dev（concurrently 子进程）
  if pkill -f "tsx watch server/index\.ts" 2>/dev/null; then
    echo "Stopped tsx server watcher"
  fi
  if pkill -f "vite --config web/vite\.config\.ts" 2>/dev/null; then
    echo "Stopped Vite dev server"
  fi
  sleep 0.3
}

case "${MODE}" in
  dev)
    echo "Restarting dev stack (API + Vite)…"
    stop_dev_children
    stop_port "${API_PORT}"
    exec npm run dev
    ;;
  prod)
    echo "Deploying production (build + start)…"
    stop_dev_children
    stop_port "${API_PORT}"
    npm run build
    exec npm start
    ;;
  *)
    echo "Usage: $0 [dev|prod]"
    echo "  dev — default; kill old listeners then npm run dev"
    echo "  prod — kill old listeners, npm run build, npm start"
    echo "API port: PORT env (default 8787)."
    exit 1
    ;;
esac
