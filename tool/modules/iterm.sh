#!/usr/bin/env bash
# iTerm2 backup and restore

ITERM_PLIST="$HOME/Library/Preferences/com.googlecode.iterm2.plist"
ITERM_REPO_PATH="$REPO_DIR/iterm/com.googlecode.iterm2.plist"

iterm_backup() {
  echo "  [iTerm2] backing up..."
  if [[ ! -f "$ITERM_PLIST" ]]; then
    echo "  [iTerm2] plist not found, skipping."
    return
  fi
  mkdir -p "$REPO_DIR/iterm"
  # Export defaults to ensure plist is flushed from memory
  defaults export com.googlecode.iterm2 "$ITERM_REPO_PATH"
  echo "  [iTerm2] done."
}

iterm_restore() {
  echo "  [iTerm2] restoring..."
  if [[ ! -f "$ITERM_REPO_PATH" ]]; then
    echo "  [iTerm2] no backup found, skipping."
    return
  fi
  safe_backup "$ITERM_PLIST"
  defaults import com.googlecode.iterm2 "$ITERM_REPO_PATH"
  echo "  [iTerm2] done. Restart iTerm2 to apply changes."
}
