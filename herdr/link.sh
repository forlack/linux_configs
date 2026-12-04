#!/usr/bin/env bash
# Symlink personal Herdr configs, theme, layout, and custom mods into ~/.config/herdr-app.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIVE="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"

mkdir -p "$LIVE/themes" "$LIVE/layouts" "$LIVE/mods"

link_item() {
  local src="$1" dst="$2"
  if [ -L "$dst" ] && [ "$(readlink "$dst")" = "$src" ]; then
    return
  fi
  if [ -e "$dst" ] || [ -L "$dst" ]; then
    mv "$dst" "${dst}.bak.$(date +%s)"
  fi
  ln -s "$src" "$dst"
  printf 'linked %s -> %s\n' "$dst" "$src"
}

if [[ "$(uname -s)" == "Darwin" ]]; then
  link_item "$REPO/keys.macos.json" "$LIVE/keys.json"
else
  link_item "$REPO/keys.json" "$LIVE/keys.json"
fi

for f in settings.json AGENTS.local.md themes/cosmic-dark.json layouts/cosmic.json; do
  link_item "$REPO/$f" "$LIVE/$f"
done

for d in "$REPO"/mods/*/; do
  name="$(basename "$d")"
  link_item "${d%/}" "$LIVE/mods/$name"
done

echo "Done. Switch layout with: herdr-app do layout.switch --name cosmic"
