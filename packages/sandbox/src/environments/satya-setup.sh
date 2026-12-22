#!/bin/bash
# Satya's environment's setup hook: his shell, dotfiles and CLIs on top of
# the image. Coworkers make their own environments (superset environments create). Runs once as the sandbox user, with sudo, in the golden
# after the boot runner has checked the monorepo out under /workspace; the
# environment row stores it as its `setup` override, and a fork inherits the
# result. Its `start` counterpart is the repository's own dev-stack.cloud.sh.
set -uo pipefail

log() { printf '[satya-setup] %s\n' "$1"; }

# The sandbox API runs commands with no USER in their env; bash under set -u
# exits 127 on the first reference.
ME="$(id -un)"
CONFIG_REPO="${SUPERSET_INTERNAL_CONFIG_REPO:-https://github.com/saddlepaddle/config.git}"
CONFIG_DIR="$HOME/code/config"
# The release runs this in the primary checkout; the box's start hook runs
# there too, so the dev-stack scripts below take the checkout as their cwd.
WORKSPACE="$(pwd)"

# A snapshot keeps every block the root disk ever wrote, even after a delete,
# so download caches go to tmpfs. The VM mounts a 64 MB /dev/shm until the
# desktop grows it. Bun's own cache stays on disk: node_modules is hardlinked
# into it.
sudo mount -o remount,size=50% /dev/shm 2>/dev/null || true
if ! CACHE_DIR="$(mktemp -d /dev/shm/satya-setup.XXXXXX 2>/dev/null)"; then
  CACHE_DIR="$(mktemp -d)"
  log "no /dev/shm; download caches go to $CACHE_DIR on disk"
fi
trap 'sudo rm -rf "$CACHE_DIR"' EXIT

export DEBIAN_FRONTEND=noninteractive
# The bundle writes /etc/zsh/zprofile before zsh is installed, and dpkg asks
# about a config file it did not create; keep the bundle's. On failure, logs
# apt's last lines tagged, since the release keeps only this script's lines.
apt_install() {
	local output
	if ! output="$(sudo -E apt-get install -y -qq -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold "$@" 2>&1)"; then
		log "apt-get install $* failed:"
		tail -n 20 <<<"$output" | while IFS= read -r line; do log "  $line"; done
		exit 1
	fi
}

sudo -E apt-get update -qq
# The image carries the toolchain; these are the internal team's shell tools.
apt_install --no-install-recommends zsh fzf silversearcher-ag neovim postgresql-client
log "shell tooling installed"
# An image built before clang-16 moved into it lacks the compiler the desktop's native build needs.
command -v clang++-16 >/dev/null || { apt_install --no-install-recommends clang-16; log "clang-16 installed"; }
# neonctl: a workspace branches the database for itself on its first start,
# the same way .paradev/setup.sh does on a laptop.
sudo npm_config_cache="$CACHE_DIR/npm" npm install -g neonctl@2 >/dev/null 2>&1 && log "neonctl $(neonctl --version 2>/dev/null) installed" || { log "neonctl install failed"; exit 1; }

# vercel, wrangler, eas: day-to-day deploy/build CLIs (Vercel projects,
# Cloudflare Workers apps, Expo mobile) an engineer reaches for directly
# instead of waiting on CI. agent-device drives an EAS simulator.
sudo npm_config_cache="$CACHE_DIR/npm" npm install -g vercel wrangler eas-cli agent-device >/dev/null 2>&1 && log "vercel $(vercel --version 2>/dev/null), wrangler $(wrangler --version 2>/dev/null), eas $(eas --version 2>/dev/null), agent-device $(agent-device --version 2>/dev/null) installed" || { log "vercel/wrangler/eas-cli/agent-device install failed"; exit 1; }

# ntn (Notion), stripe: each reads its credential from the environment's
# variables, NOTION_API_TOKEN and STRIPE_API_KEY.
sudo npm_config_cache="$CACHE_DIR/npm" npm install -g ntn >/dev/null 2>&1 && log "ntn $(ntn --version 2>/dev/null) installed" || { log "ntn install failed"; exit 1; }
curl -fsSL https://packages.stripe.dev/api/security/keypair/stripe-cli-gpg/public | gpg --dearmor | sudo tee /usr/share/keyrings/stripe.gpg >/dev/null
echo "deb [signed-by=/usr/share/keyrings/stripe.gpg] https://packages.stripe.dev/stripe-cli-debian-local stable main" | sudo tee /etc/apt/sources.list.d/stripe.list >/dev/null
sudo -E apt-get update -qq
apt_install stripe
log "stripe $(stripe --version 2>/dev/null) installed"

# cloudflared: scripts/cloud-e2e-dev.ts opens its tunnel with it.
CLOUDFLARED_VERSION=2026.11.0
CLOUDFLARED_SHA256=51f7c68b57ed7269164075d7e789efce5b59355982f06392deeb037d982a51fd
curl -fsSL -o "$CACHE_DIR/cloudflared" "https://github.com/cloudflare/cloudflared/releases/download/$CLOUDFLARED_VERSION/cloudflared-linux-amd64" &&
  echo "$CLOUDFLARED_SHA256  $CACHE_DIR/cloudflared" | sha256sum -c --quiet &&
  sudo install -m 755 "$CACHE_DIR/cloudflared" /usr/local/bin/cloudflared &&
  log "$(cloudflared --version 2>/dev/null) installed" || { log "cloudflared install failed"; exit 1; }

# The dev stack and the workspace's database are the repository's own
# .paradev/setup.cloud.sh and .paradev/dev-stack.cloud.sh, run by the start
# hook. This environment only adds what is not in the repository: the shell
# tooling above, and neonctl, which setup.cloud.sh calls.

if [ ! -d "$HOME/.oh-my-zsh" ]; then
  sh -c "$(curl -fsSL https://raw.githubusercontent.com/ohmyzsh/ohmyzsh/master/tools/install.sh)" \
    "" --unattended >/dev/null 2>&1
  log "oh-my-zsh installed"
fi

if [ -d "$CONFIG_DIR/.git" ]; then
  git -C "$CONFIG_DIR" pull --ff-only >/dev/null 2>&1 && log "config repo updated"
else
  mkdir -p "$(dirname "$CONFIG_DIR")"
  git clone --depth 1 "$CONFIG_REPO" "$CONFIG_DIR" >/dev/null 2>&1 &&
    log "config repo cloned"
fi

ZSH_CUSTOM="$HOME/.oh-my-zsh/custom"
for plugin in zsh-autosuggestions zsh-syntax-highlighting; do
  if [ ! -d "$ZSH_CUSTOM/plugins/$plugin" ]; then
    git clone --depth 1 "https://github.com/zsh-users/$plugin" \
      "$ZSH_CUSTOM/plugins/$plugin" >/dev/null 2>&1 && log "$plugin installed"
  fi
done

if [ -d "$CONFIG_DIR/zsh/themes" ]; then
  mkdir -p "$ZSH_CUSTOM/themes"
  cp "$CONFIG_DIR"/zsh/themes/*.zsh-theme "$ZSH_CUSTOM/themes/" 2>/dev/null &&
    log "themes installed from config repo"
fi

# config.zsh sources oh-my-zsh itself. A second source from the installer's
# .zshrc rewrites the completion dump on every shell start (about 0.6 s).
if grep -qs "oh-my-zsh.sh" "$CONFIG_DIR/zsh/config.zsh" &&
  grep -qs '^source \$ZSH/oh-my-zsh\.sh$' "$HOME/.zshrc"; then
  sed -i '/^source \$ZSH\/oh-my-zsh\.sh$/d' "$HOME/.zshrc"
  log "installer's oh-my-zsh source removed from .zshrc"
fi

if ! grep -qs "code/config/zsh/config.zsh" "$HOME/.zshrc" 2>/dev/null; then
  cat >> "$HOME/.zshrc" <<'ZRC'
export ZSH="$HOME/.oh-my-zsh"
[ -f "$HOME/code/config/zsh/config.zsh" ] && source "$HOME/code/config/zsh/config.zsh"
ZRC
  log ".zshrc wired to config repo"
fi

if command -v zsh >/dev/null && [ "$(getent passwd "$ME" | cut -d: -f7)" != "$(command -v zsh)" ]; then
  sudo chsh -s "$(command -v zsh)" "$ME"
  log "login shell set to zsh"
fi

if [ -d "$WORKSPACE/.git" ] && [ ! -d "$WORKSPACE/node_modules" ]; then
  log "installing dependencies (several minutes)"
  if (cd "$WORKSPACE" &&
    electron_config_cache="$CACHE_DIR/electron" ELECTRON_CACHE="$CACHE_DIR/electron" \
    npm_config_devdir="$CACHE_DIR/node-gyp" \
    bun install --frozen-lockfile >/tmp/bun-install.log 2>&1); then
    rm -rf "$HOME/.cache/electron" "$HOME/.cache/node-gyp" "$HOME/.electron-gyp"
    log "dependencies installed"
  else
    log "bun install failed:"
    tail -n 30 /tmp/bun-install.log
    exit 1
  fi
fi

log "done"
