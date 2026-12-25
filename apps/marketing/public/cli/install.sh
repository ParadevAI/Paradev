#!/bin/sh
# Paradev CLI installer
#
# Usage:
#   curl -fsSL https://paradev.com/cli/install.sh | sh
#
# Installs the Paradev CLI and host-service to ~/.paradev/runtime/.
# Adds ~/.paradev/runtime/bin to PATH via your shell profile.

set -eu

REPO="paradevai/paradev"
TAG="${SUPERSET_VERSION:-latest}"

BOLD='\033[1m'
GREEN='\033[32m'
YELLOW='\033[33m'
RED='\033[31m'
RESET='\033[0m'

info() { printf "${GREEN}==>${RESET} %s\n" "$1" >&2; }
warn() { printf "${YELLOW}warning:${RESET} %s\n" "$1" >&2; }
error() { printf "${RED}error:${RESET} %s\n" "$1" >&2; exit 1; }

detect_target() {
    os="$(uname -s)"
    arch="$(uname -m)"

    case "$os" in
        Darwin)
            case "$arch" in
                arm64) echo "darwin-arm64" ;;
                x86_64) echo "darwin-x64" ;;
                *) error "Unsupported macOS architecture: $arch" ;;
            esac
            ;;
        Linux)
            case "$arch" in
                x86_64) echo "linux-x64" ;;
                aarch64|arm64) echo "linux-arm64" ;;
                *) error "Unsupported Linux architecture: $arch (only x64 and arm64 are supported)" ;;
            esac
            ;;
        *)
            error "Unsupported OS: $os (only macOS and Linux are supported)"
            ;;
    esac
}

download_release() {
    printf '%s\n' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.]+)?$' || error "Invalid release version"
    status="$(curl -fsSL -o "$stage/archive.tar.gz" -w '%{http_code}' "$base/cli-v$version/paradev-$target.tar.gz")"
}

install_release() {
    base="https://github.com/$REPO/releases/download"
    version="${TAG#cli-v}"
    if [ "$version" != latest ] && ! download_release; then
        # Desktop releases can ship without a matching CLI release.
        [ "$show_steps" = no ] && [ "$status" = 404 ] || error "Cannot install CLI $version."
        warn "No managed CLI $version for $target. Installing the latest managed release."
        version=latest
    fi
    if [ "$version" = latest ]; then
        version="$(curl -fsSL "$base/cli-v2-latest/version.txt")" || error "No safe release available. Do not run the old update command."
        download_release || error "Cannot install CLI $version."
    fi
    mkdir "$stage/new"
    tar -xzf "$stage/archive.tar.gz" -C "$stage/new"
    "$stage/new/lib/node" "$stage/new/lib/install.mjs" "$INSTALL_DIR" "$stage/new" "$version"
}

detect_shell_profile() {
    case "${SHELL:-}" in
        */zsh) echo "$HOME/.zshrc" ;;
        */bash)
            if [ -f "$HOME/.bash_profile" ]; then
                echo "$HOME/.bash_profile"
            else
                echo "$HOME/.bashrc"
            fi
            ;;
        */fish) echo "$HOME/.config/fish/config.fish" ;;
        *) echo "" ;;
    esac
}

update_path() {
    bin_dir="$INSTALL_DIR/bin"

    # Check if it's already in PATH
    case ":$PATH:" in
        *":$bin_dir:"*)
            info "$bin_dir is already in PATH"
            return
            ;;
    esac

    profile="$(detect_shell_profile)"
    if [ -z "$profile" ]; then
        warn "Could not detect your shell profile. Add this to your shell config:"
        printf "  export PATH=\"%s:\$PATH\"\n" "$bin_dir"
        return
    fi

    export_line="export PATH=\"$bin_dir:\$PATH\""
    if [ "$profile" = "$HOME/.config/fish/config.fish" ]; then
        export_line="set -gx PATH $bin_dir \$PATH"
    fi

    if [ -f "$profile" ] && grep -Fq "$bin_dir" "$profile"; then
        info "PATH already configured in $profile"
        return
    fi

    info "Adding $bin_dir to PATH in $profile"
    mkdir -p "$(dirname "$profile")"
    {
        printf "\n# Paradev CLI\n"
        printf "%s\n" "$export_line"
    } >> "$profile"
}

main() {
    printf "${BOLD}Installing Paradev CLI${RESET}\n\n"

    target="$(detect_target)"
    info "Platform: $target"

    show_steps=yes
    while [ "$#" -gt 0 ]; do
        case "$1" in
            --no-next-steps) show_steps=no ;;
            *) error "Unknown option $1" ;;
        esac
        shift
    done
    prefix="${SUPERSET_HOME:-$HOME/.paradev}"
    legacy_bin=""
    # Released SSH clients set this prefix and execute ~/superset/bin/superset.
    if [ "$show_steps" = no ] && [ "$prefix" = "$HOME/superset" ]; then
        legacy_bin="$prefix/bin"
        prefix="$HOME/.paradev"
        if [ -L "$HOME/superset" ] || [ -L "$legacy_bin" ]; then
            error "Cannot install through a linked legacy directory. Update the local SSH client first."
        fi
        for bin in superset superset-host; do
            path="$legacy_bin/$bin"
            if [ -e "$path" ] || [ -L "$path" ]; then
                [ "$(readlink "$path")" = "$prefix/runtime/bin/$bin" ] || error "Refusing to overwrite $path. Update the local SSH client first."
            fi
        done
    fi
    INSTALL_DIR="$prefix/runtime"
    mkdir -p "$prefix"
    stage="$(mktemp -d "$prefix/.paradev-stage-XXXXXX")"
    trap 'rm -rf "$stage"' EXIT
    install_release

    # Verify binaries exist and are executable. Tarball already ships them
    # with +x, so this is a sanity check, not a chmod fallback.
    for bin in superset superset-host; do
        path="$INSTALL_DIR/bin/$bin"
        if [ ! -f "$path" ] || [ ! -x "$path" ]; then
            error "Expected executable file not found: $path"
        fi
        if [ -n "$legacy_bin" ] && [ ! -L "$legacy_bin/$bin" ]; then
            mkdir -p "$legacy_bin"
            ln -s "$path" "$legacy_bin/$bin"
        fi
    done
    update_path

    printf "\n${GREEN}${BOLD}Installed!${RESET}\n"
    # `paradev hosts add` signs the machine in itself, so it skips this advice.
    if [ "$show_steps" = no ]; then
        return
    fi
    printf "Run ${BOLD}exec \$SHELL${RESET} (or open a new terminal) to load the updated PATH.\n"
    printf "Then run ${BOLD}paradev auth login${RESET} to get started. ${BOLD}superset${RESET} still works as an alias for ${BOLD}paradev${RESET}.\n"
}

main "$@"
