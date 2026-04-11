#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MAC_SYNC_BIN="$SCRIPT_DIR/mac-sync"
CONFIG_FILE="$HOME/.mac-sync.conf"
PLIST_DIR="$HOME/Library/LaunchAgents"

echo "=== mac-sync installer ==="

# 1. Copy config if not present
if [[ ! -f "$CONFIG_FILE" ]]; then
  cp "$SCRIPT_DIR/config/mac-sync.conf" "$CONFIG_FILE"
  echo "Config copied to $CONFIG_FILE"
  echo "IMPORTANT: Edit $CONFIG_FILE to set GIT_REMOTE before continuing."
  echo "Then re-run install.sh."
  exit 0
fi

source "$CONFIG_FILE"

# 2. Validate GIT_REMOTE is set
if [[ "$GIT_REMOTE" == "git@github.com:yourname/mac-config.git" ]]; then
  echo "Error: Please set GIT_REMOTE in $CONFIG_FILE"
  exit 1
fi

# 3. Install fswatch if missing
if ! command -v fswatch &>/dev/null; then
  echo "Installing fswatch via Homebrew..."
  brew install fswatch
fi

# 4. Set up local repo
if [[ ! -d "$REPO_DIR/.git" ]]; then
  echo "Cloning config repo to $REPO_DIR..."
  git clone "$GIT_REMOTE" "$REPO_DIR" || {
    echo "Clone failed. Initializing empty repo..."
    mkdir -p "$REPO_DIR"
    cd "$REPO_DIR"
    git init
    git remote add origin "$GIT_REMOTE"
    git checkout -b main
  }
else
  echo "Repo already exists at $REPO_DIR"
fi

# 5. Install launchd plists
mkdir -p "$PLIST_DIR"

for plist in com.user.mac-sync.plist com.user.mac-sync-watch.plist; do
  src="$SCRIPT_DIR/launchd/$plist"
  dest="$PLIST_DIR/$plist"

  # Unload if already loaded
  launchctl unload "$dest" 2>/dev/null || true

  # Replace placeholders
  sed \
    -e "s|MAC_SYNC_BIN|$MAC_SYNC_BIN|g" \
    -e "s|SYNC_INTERVAL|${SYNC_INTERVAL:-3600}|g" \
    "$src" > "$dest"

  launchctl load "$dest"
  echo "Loaded $plist"
done

echo ""
echo "=== Installation complete ==="
echo "Run 'mac-sync push' to do your first backup."
echo "Run 'mac-sync pull' on a new Mac after cloning this tool and editing ~/.mac-sync.conf"
