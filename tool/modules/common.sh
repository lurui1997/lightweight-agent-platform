#!/usr/bin/env bash
# Common helpers — sourced by mac-sync and all modules

# Safety: back up a file/dir before overwriting
# Usage: safe_backup <path>
safe_backup() {
  local target="$1"
  if [[ ! -e "$target" ]]; then return; fi
  local backup_root="${HOME}/.mac-sync-backup/$(date +%Y%m%d_%H%M%S)"
  mkdir -p "$backup_root"
  cp -r "$target" "$backup_root/"
  echo "  Backed up $target -> $backup_root/"
}

# Commit and push all staged changes in REPO_DIR
# Usage: repo_commit_push <message>
repo_commit_push() {
  local msg="$1"
  cd "$REPO_DIR" || { echo "Error: REPO_DIR not found: $REPO_DIR"; exit 1; }
  git add -A
  if git diff --cached --quiet; then
    echo "  Nothing changed, skipping commit."
    return
  fi
  git commit -m "$msg"
  git push origin main
  echo "  Pushed: $msg"
}

# Pull latest from remote
repo_pull() {
  cd "$REPO_DIR" || { echo "Error: REPO_DIR not found: $REPO_DIR"; exit 1; }
  git pull --rebase origin main
}

# Top-level push: called by `mac-sync push`
cmd_push() {
  echo "==> Pushing configs to remote..."
  iterm_backup
  alfred_backup
  homebrew_backup
  dotfiles_backup
  repo_commit_push "sync: $(date '+%Y-%m-%d %H:%M:%S')"
  echo "==> Done."
}

# Top-level pull: called by `mac-sync pull`
cmd_pull() {
  echo "==> Pulling configs from remote..."
  repo_pull
  iterm_restore
  alfred_restore
  homebrew_restore
  dotfiles_restore
  echo "==> Done."
}

# Top-level status
cmd_status() {
  echo "=== mac-sync status ==="
  echo "Repo: $REPO_DIR"
  cd "$REPO_DIR" || { echo "Error: REPO_DIR not found: $REPO_DIR"; exit 1; }
  echo "Last commits:"
  git log --oneline -5
  echo ""
  if pgrep -f "fswatch.*mac-sync" > /dev/null 2>&1; then
    echo "Watcher: running"
  else
    echo "Watcher: not running"
  fi
}

# Top-level watch: run fswatch, trigger push on change
cmd_watch() {
  local watch_paths=(
    "$HOME/Library/Preferences/com.googlecode.iterm2.plist"
    "$HOME/Library/Application Support/Alfred"
  )
  for f in "${DOTFILES[@]}"; do
    watch_paths+=("$HOME/$f")
  done

  echo "Starting fswatch watcher..."
  fswatch -o "${watch_paths[@]}" | while read -r _count; do
    echo "  Change detected, pushing..."
    cmd_push
  done
}

# Uninstall: remove launchd jobs
cmd_uninstall() {
  local plist_dir="$HOME/Library/LaunchAgents"
  for plist in com.user.mac-sync.plist com.user.mac-sync-watch.plist; do
    local path="$plist_dir/$plist"
    if [[ -f "$path" ]]; then
      launchctl unload "$path" 2>/dev/null || true
      rm "$path"
      echo "Removed $path"
    fi
  done
  echo "Uninstalled. Repo at $REPO_DIR is untouched."
}
