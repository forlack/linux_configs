# Herdr local setup

Personal Herdr configuration, COSMIC Dark theme, tmux-style keybindings, and custom mods. Source of truth lives in `~/linux_configs/herdr/` and is symlinked into `~/.config/herdr-app/`.

## Rules
- Never edit Herdr's shipped files (`AGENTS.md`, `*.d.ts`, `layouts/main.json`, `mods/files`, `mods/sheet-side`, `mods/sheet-tabs`, `mods/new-menu`, `mods/picker`) — Herdr overwrites them on startup. Edit the `cosmic-*` clones instead.
- Never `rm` symlinked config files and recreate them; edit through the symlink (or edit in `~/linux_configs/herdr/`).
- Run `herdr-app check ~/.config/herdr-app/mods/<name>` after every mod edit and check `herdr-app status` for `errors: []`.

## Commands
- Sync symlinks on a new machine (Linux or macOS): `~/linux_configs/herdr/link.sh`
- Switch to personal layout: `herdr-app do layout.switch --name cosmic`
- Verify a mod: `herdr-app check ~/.config/herdr-app/mods/<name>`
- Verify live window state: `herdr-app status`

## Conventions
- **Theme & Layout:** `themes/cosmic-dark.json` (`#101010` terminal, `#1B1B1B` chrome, `#49BAC8` cyan accent) + `layouts/cosmic.json` (cloned from `main`; 1px cyan split divider only, no 4-sided pane borders, `veil: 0.35` inactive-pane dimming, `sidebar_button: "hide"`).
- **Keybindings:** `keys.json` (Linux) / `keys.macos.json` (macOS) bind `alt-j` / `alt-k` to `tab.prev` / `tab.next`, `ctrl-space` to `mod.open:tmux-leader`, and `ctrl-shift-k` / `cmd-k` to `mod.open:cosmic-picker`.
- **Agents:** `+` launcher (`cosmic-new-menu` via `cosmic-tabs`) is filtered to `claude`, `codex`, and `antigravity` (`agy`).
- **Files panel:** `cosmic-files` hides dotfiles by default with a `.*` header toggle.

## Gotchas
- GPUI rejects CSS `"transparent"` — always use `"#00000000"`.
- `localStorage` is scoped by `(mod, props)` and overlays get a unique `props().overlay` each open — use `shared()` / `setShared()` for state that must persist across popup opens.
- `kind: "window"` overlays do not take keyboard focus on open; use `kind: "dialog"` for interactive terminal popups and call `closeOverlay(leader)` *before* `openOverlay(dialog)` so closing the leader doesn't steal focus back.
- `InputState` fires `"submit"` on `Ctrl+Enter` / `Shift+Enter` too — track `on_modifiers_changed` and guard with a one-shot flag so modified Enter doesn't fire two commands.
- `fish_greeting` in `~/linux_configs/fish/config*.fish` skips `fastfetch` when `HC_TERMINAL_ID` is set.

## Layout (`~/linux_configs/herdr/`)
- `mods/tmux-leader/` + `mods/tmux-help/`: minimal `PREFIX ?` pill on `Ctrl+Space`; `?` opens cheatsheet; `f` scratchpad, `b` btop, `e` yazi, `/` session picker, `w`/`s` tab picker.
- `mods/scratchpad-bar/`: draggable titlebar shared by `f`, `b`, and `e` popups.
- `mods/session-picker/`: native Claude/Codex/`agy` session picker reusing `~/.cache/sesh-picker/index.tsv`, `~/.codex/session_index.jsonl`, and `~/.gemini/antigravity-cli/conversation_summaries.db` (`Tab` scope, `Ctrl+p` preview, `Ctrl+r` rename, `Enter` tab, `Ctrl+Enter` space, `Shift+Enter` split).
- `mods/cosmic-side/` + `mods/quota-popup/`: adds a `%` quota button next to Settings showing cached + live `% left` for Claude, Codex, and `agy`.
- `mods/cosmic-picker/`: resolves live agent/session/program names for unnamed tabs.
