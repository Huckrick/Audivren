#!/usr/bin/env bash
set -euo pipefail

# Audivren Studio Quick Launcher (double-click in Finder or run in Terminal)
# Defaults to the native Tauri 2 desktop Studio window (no browser required).
# Optional flags:
#   ./start-studio.command              -> Launch native Tauri 2 desktop window (default)
#   ./start-studio.command --web        -> Launch loopback web host & open browser
#   ./start-studio.command --web --port 4400 -> Use custom port in web mode

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

if [ -x "$SCRIPT_DIR/.tools/node/bin/node" ]; then
  NODE_BIN="$SCRIPT_DIR/.tools/node/bin/node"
  export PATH="$SCRIPT_DIR/.tools/node/bin:$SCRIPT_DIR/node_modules/.bin:$PATH"
elif command -v node >/dev/null 2>&1; then
  NODE_BIN="$(command -v node)"
  export PATH="$SCRIPT_DIR/node_modules/.bin:$PATH"
else
  echo "Error: Node.js not found. Please run pnpm setup:node or install Node 24."
  read -r -p "Press Enter to exit..."
  exit 1
fi

exec "$NODE_BIN" "$SCRIPT_DIR/scripts/dev-studio.mjs" --open "$@"
