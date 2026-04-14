#!/usr/bin/env bash
# 等 API 监听后再起 Vite，避免 /api 代理在启动瞬间 ECONNREFUSED。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
PORT="${PORT:-8787}"
export PORT
# 不可对 wait-on 使用 exec：否则进程被 wait-on 替换，结束后不会执行后面的 vite。
npx wait-on "tcp:127.0.0.1:${PORT}" && exec npx vite --config web/vite.config.ts
