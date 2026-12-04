#!/usr/bin/env bash
# An environment build runs this once; its result is what every new cloud workspace starts from.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE_DIR="$(mktemp -d)"
trap 'rm -rf "$CACHE_DIR"' EXIT

missing=()
command -v neonctl >/dev/null || missing+=("neonctl@2")
command -v eas >/dev/null || missing+=("eas-cli")
command -v agent-device >/dev/null || missing+=("agent-device")
if [ ${#missing[@]} -gt 0 ]; then
  echo "install: npm install -g ${missing[*]}"
  sudo npm_config_cache="$CACHE_DIR/npm" npm install -g --no-audit --no-fund "${missing[@]}"
fi

cd "$ROOT_DIR"
electron_config_cache="$CACHE_DIR/electron" ELECTRON_CACHE="$CACHE_DIR/electron" \
  npm_config_devdir="$CACHE_DIR/node-gyp" \
  bun install --frozen-lockfile
rm -rf "$HOME/.cache/electron" "$HOME/.cache/node-gyp" "$HOME/.electron-gyp"

echo "install: neonctl $(neonctl --version), eas $(eas --version | head -n 1), agent-device $(agent-device --version)"
