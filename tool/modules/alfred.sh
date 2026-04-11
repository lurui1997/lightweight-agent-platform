#!/usr/bin/env bash
# Alfred backup and restore

ALFRED_SRC="$HOME/Library/Application Support/Alfred/Alfred.alfredpreferences"
ALFRED_REPO_PATH="$REPO_DIR/alfred/Alfred.alfredpreferences"

alfred_backup() {
  echo "  [Alfred] backing up..."
  if [[ ! -d "$ALFRED_SRC" ]]; then
    echo "  [Alfred] preferences directory not found, skipping."
    return
  fi
  mkdir -p "$REPO_DIR/alfred"
  rsync -a --delete "$ALFRED_SRC/" "$ALFRED_REPO_PATH/"
  echo "  [Alfred] done."
}

alfred_restore() {
  echo "  [Alfred] restoring..."
  if [[ ! -d "$ALFRED_REPO_PATH" ]]; then
    echo "  [Alfred] no backup found, skipping."
    return
  fi
  safe_backup "$ALFRED_SRC"
  mkdir -p "$(dirname "$ALFRED_SRC")"
  rsync -a --delete "$ALFRED_REPO_PATH/" "$ALFRED_SRC/"
  echo "  [Alfred] done."
  echo "  [Alfred] NOTE: In Alfred > Preferences > Advanced, set sync folder to:"
  echo "    $ALFRED_SRC"
}
