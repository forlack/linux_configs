#!/usr/bin/env bash
set -euo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "sync-macos.sh only supports macOS." >&2
  exit 1
fi

if ! command -v brew >/dev/null 2>&1; then
  echo "Homebrew is required before running this script." >&2
  exit 1
fi

brew install fish tmux btop yazi fzf ripgrep python eza bat zoxide starship fastfetch dockutil gh git-lfs lazygit direnv
brew install --cask kitty font-jetbrains-mono

mkdir -p "$HOME/.config/fish/conf.d" "$HOME/.config/kitty" "$HOME/.config" "$HOME/.tmux/plugins"

ln -sf "$repo_dir/fish/config.macos.fish" "$HOME/.config/fish/config.fish"
ln -sf "$repo_dir/fish/conf.d/done.fish" "$HOME/.config/fish/conf.d/done.fish"
ln -sf "$repo_dir/kitty/kitty.macos.conf" "$HOME/.config/kitty/kitty.conf"
ln -sf "$repo_dir/tmux/tmux.macos.conf" "$HOME/.tmux.conf"
ln -sf "$repo_dir/starship/starship.toml" "$HOME/.config/starship.toml"

# Preserve a machine's existing Codex config before linking the tracked Mac config.
mkdir -p "$HOME/.codex/hooks"
if [[ -e "$HOME/.codex/config.toml" && ! -L "$HOME/.codex/config.toml" ]]; then
  cp -p "$HOME/.codex/config.toml" "$(mktemp "$HOME/.codex/config.toml.backup.XXXXXX")"
fi
ln -sf "$repo_dir/codex/config.macos.toml" "$HOME/.codex/config.toml"
ln -sf "$repo_dir/codex/hooks/bell.sh" "$HOME/.codex/hooks/bell.sh"

"$repo_dir/herdr/link.sh"


if [[ ! -d "$HOME/.tmux/plugins/tpm" ]]; then
  git clone https://github.com/tmux-plugins/tpm "$HOME/.tmux/plugins/tpm"
fi

"$HOME/.tmux/plugins/tpm/bin/install_plugins" || true

"$repo_dir/scripts/macos-defaults.sh"

git lfs install

fish_path="$(brew --prefix)/bin/fish"
if ! grep -qx "$fish_path" /etc/shells; then
  echo "Add fish to /etc/shells with:"
  echo "  echo '$fish_path' | sudo tee -a /etc/shells"
fi

if [[ "${SHELL:-}" != "$fish_path" ]]; then
  echo "Set fish as your login shell with:"
  echo "  chsh -s '$fish_path'"
fi

echo "Optional: enable Touch ID for sudo with:"
echo "  sudo cp /etc/pam.d/sudo_local.template /etc/pam.d/sudo_local"
echo "  sudo sed -i '' 's/^#auth/auth/' /etc/pam.d/sudo_local"

echo "macOS configs synced from $repo_dir"
