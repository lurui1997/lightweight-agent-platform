# mac-sync Design Spec
Date: 2026-04-11

## Overview

A shell-script-based tool that automatically backs up and restores Mac configuration to a private GitHub/GitLab repository. Supports iTerm2, Alfred, Homebrew, and dotfiles. Syncs on a timer (launchd) and on file change (fswatch), with manual push/pull commands.

## Architecture

```
mac-sync/
├── mac-sync              # Main CLI entry point
├── install.sh            # One-command installer
├── modules/
│   ├── iterm.sh          # iTerm2 backup/restore
│   ├── alfred.sh         # Alfred backup/restore
│   ├── homebrew.sh       # Brewfile export/restore
│   └── dotfiles.sh       # .zshrc/.bashrc/.gitconfig etc.
├── config/
│   └── mac-sync.conf     # User config (git remote, sync interval, dotfile list)
└── launchd/
    └── com.user.mac-sync.plist  # launchd timer config
```

## Data Flow

- `mac-sync push` → each module copies config files into the local git repo → `git commit && git push`
- `mac-sync pull` → `git pull` → each module restores files to system locations
- `launchd` fires `mac-sync push` on a configurable interval (default: 1 hour)
- `fswatch` watches key config directories; any change triggers `mac-sync push`

## Modules

### iTerm2
- **Backup:** Copy `~/Library/Preferences/com.googlecode.iterm2.plist` into repo
- **Restore:** Copy plist back; prompt user to restart iTerm2

### Alfred
- **Backup:** Copy `~/Library/Application Support/Alfred/Alfred.alfredpreferences` (entire directory) into repo
- **Restore:** Copy back; prompt user to re-point Alfred to the preferences folder in Alfred settings

### Homebrew
- **Backup:** Run `brew bundle dump --force` to generate `Brewfile` in repo
- **Restore:** Run `brew bundle install --no-upgrade` to install missing packages

### Dotfiles
- **Files tracked:** `.zshrc`, `.bashrc`, `.bash_profile`, `.gitconfig`, `.vimrc`, `.ssh/config` (configurable in `mac-sync.conf`)
- **Strategy:** Symlink — repo holds the canonical file; `~/` symlinks point into the repo
- **Restore:** Replace existing files with symlinks into repo directory

## Configuration (`mac-sync.conf`)

```bash
GIT_REMOTE="git@github.com:yourname/mac-config.git"
SYNC_INTERVAL=3600          # seconds, used in launchd plist
DOTFILES=(.zshrc .gitconfig .vimrc .ssh/config)
REPO_DIR="$HOME/.mac-sync-repo"
```

## Install / Uninstall

- `install.sh` clones the config repo (or initializes a new one), copies the launchd plist to `~/Library/LaunchAgents/`, runs `launchctl load`, and installs fswatch via Homebrew if missing.
- `mac-sync uninstall` unloads launchd job, removes plist, stops fswatch watcher.

## Commands

| Command | Action |
|---------|--------|
| `mac-sync push` | Backup all configs and push to remote |
| `mac-sync pull` | Pull from remote and restore all configs |
| `mac-sync status` | Show last sync time, git log, and watcher status |
| `mac-sync watch` | Start fswatch watcher in foreground (used by launchd) |
| `mac-sync install` | Alias for install.sh |
| `mac-sync uninstall` | Remove launchd job and watcher |

## Safety

- Before any restore, current configs are backed up to `~/.mac-sync-backup/<timestamp>/`
- Conflicts (git merge conflicts) are logged and reported; restore aborts rather than silently clobbering

## Dependencies

- `git` (pre-installed on macOS)
- `fswatch` (installed via Homebrew by install.sh)
- `brew` (user must have Homebrew installed)
