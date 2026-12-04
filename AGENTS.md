# Agent notes

This repo is Chase's dotfiles source-of-truth. Prefer editing files in this repo, then syncing or symlinking the live config paths.

On CachyOS/Linux, use the default files. On macOS, use the `*.macos.*` files and `scripts/sync-macos.sh`. macOS UI/defaults live in `scripts/macos-defaults.sh`.

## Symlink map

| Live path                              | Repo path                  |
| -------------------------------------- | -------------------------- |
| `~/.config/fish/config.fish`           | `fish/config.fish` on Linux, `fish/config.macos.fish` on macOS |
| `~/.config/fish/conf.d/done.fish`      | `fish/conf.d/done.fish` on macOS |
| `~/.config/kitty/kitty.conf`           | `kitty/kitty.conf` on Linux, `kitty/kitty.macos.conf` on macOS |
| `~/.tmux.conf` (note: `$HOME`, not `~/.config/tmux/`) | `tmux/tmux.conf` on Linux, `tmux/tmux.macos.conf` on macOS |
| `~/.config/starship.toml`              | `starship/starship.toml` on macOS |
| `~/.claude/settings.json`              | `claude/settings.json`     |
| `~/.claude/hooks/block-dangerous.sh`   | `claude/hooks/block-dangerous.sh` |
| `~/.claude/hooks/notify-done.sh`       | `claude/hooks/notify-done.sh` |
| `~/.codex/config.toml`                 | `codex/config.toml` on Linux, `codex/config.macos.toml` on macOS |
| `~/.codex/hooks/bell.sh`               | `codex/hooks/bell.sh`      |
| `~/.gitconfig`                         | `git/gitconfig` on Linux (credential helper path is `/usr/bin/gh`; not wired into `sync-macos.sh`). Uses the GitHub noreply email so commits don't expose the Gmail address |
| `~/.config/herdr-app/{keys.json,settings.json,AGENTS.local.md,themes/cosmic-dark.json,layouts/cosmic.json,mods/*}` | `herdr/` (run `./herdr/link.sh` on a new machine to symlink all personal Herdr configs and mods) |

Firefox macOS profile `user.js` links to `firefox/user.macos.js`; find the active
profile through `about:profiles` (profile directory names vary by machine).

## Rules

- **Do not** `rm` a live config path and re-create it as a regular file — that severs the symlink. Write through it (Edit/Write/`>` all follow symlinks correctly).
- When adding a new config to track: move the file into this repo, then `ln -s <abs-repo-path> <live-path>`.
- For macOS setup, prefer running `./scripts/sync-macos.sh` from the repo root instead of hand-copying files.
- Keep privileged macOS steps, such as Touch ID sudo and `chsh`, documented instead of forcing them in scripts.
- After editing, commit + push from `~/linux_configs` like any normal repo.

## Bell-notification chain

`claude/hooks/notify-done.sh` (and the inline Stop hook in `claude/settings.json`) emits `\a` to the controlling tty when a Claude turn ends. The notification is the product of three pieces working together — don't "fix" one in isolation:

1. **Claude Stop hook** → writes `\a` to `/dev/<tty>`.
2. **kitty** has `enable_audio_bell no` → visual bell only, no sound.
3. **tmux** has bell-on-activity → window gets flagged so you notice across panes.

Codex has the same chain via its own Stop hook: `codex/hooks/bell.sh`, wired up in `codex/config.toml` under `[[hooks.Stop]]`. Same tty-bell logic as Claude's, kept as a separate script/config so editing one tool's hook never touches the other's.
