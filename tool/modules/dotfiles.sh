#!/usr/bin/env bash
# Dotfiles backup and restore via symlinks

DOTFILES_REPO="$REPO_DIR/dotfiles"

dotfiles_backup() {
  echo "  [Dotfiles] backing up..."
  mkdir -p "$DOTFILES_REPO"
  for rel in "${DOTFILES[@]}"; do
    local src="$HOME/$rel"
    local dest="$DOTFILES_REPO/$(echo "$rel" | tr '/' '__')"
    if [[ -e "$src" && ! -L "$src" ]]; then
      cp -r "$src" "$dest"
      echo "    copied $rel"
    elif [[ -L "$src" ]]; then
      # Already a symlink pointing into repo — copy the content
      cp -r "$(readlink "$src")" "$dest" 2>/dev/null || true
      echo "    synced symlink $rel"
    else
      echo "    skipping $rel (not found)"
    fi
  done
  echo "  [Dotfiles] done."
}

dotfiles_restore() {
  echo "  [Dotfiles] restoring via symlinks..."
  mkdir -p "$DOTFILES_REPO"
  for rel in "${DOTFILES[@]}"; do
    local dest_file="$DOTFILES_REPO/$(echo "$rel" | tr '/' '__')"
    local link="$HOME/$rel"
    if [[ ! -e "$dest_file" ]]; then
      echo "    skipping $rel (no backup)"
      continue
    fi
    safe_backup "$link"
    # Remove existing file/symlink so we can create our symlink
    rm -rf "$link"
    # Ensure parent directory exists
    mkdir -p "$(dirname "$link")"
    ln -s "$dest_file" "$link"
    echo "    linked $rel -> $dest_file"
  done
  echo "  [Dotfiles] done."
}
