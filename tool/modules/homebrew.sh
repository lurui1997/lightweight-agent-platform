#!/usr/bin/env bash
# Homebrew Brewfile backup and restore

BREWFILE_PATH="$REPO_DIR/homebrew/Brewfile"

homebrew_backup() {
  echo "  [Homebrew] dumping Brewfile..."
  if ! command -v brew &>/dev/null; then
    echo "  [Homebrew] brew not found, skipping."
    return
  fi
  mkdir -p "$REPO_DIR/homebrew"
  brew bundle dump --file="$BREWFILE_PATH" --force
  echo "  [Homebrew] done."
}

homebrew_restore() {
  echo "  [Homebrew] restoring from Brewfile..."
  if [[ ! -f "$BREWFILE_PATH" ]]; then
    echo "  [Homebrew] no Brewfile found, skipping."
    return
  fi
  if ! command -v brew &>/dev/null; then
    echo "  [Homebrew] brew not installed. Install from https://brew.sh first."
    return
  fi
  brew bundle install --file="$BREWFILE_PATH" --no-upgrade
  echo "  [Homebrew] done."
}
