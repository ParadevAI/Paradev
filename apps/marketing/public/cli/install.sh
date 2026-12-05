#!/bin/sh
# Paradev CLI installer
#
# Usage:
#   curl -fsSL https://paradev.com/cli/install.sh | sh
#
# Installs the Paradev CLI and host-service to ~/superset/.
# Adds ~/superset/bin to PATH via your shell profile.

set -eu

REPO="paradevai/paradev"
INSTALL_DIR="${SUPERSET_HOME:-$HOME/superset}"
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

download_tarball() {
    target="$1"
    tarball="superset-${target}.tar.gz"

    latest_url="https://github.com/${REPO}/releases/download/cli-latest/${tarball}"
    if [ "$TAG" = "latest" ]; then
        url="$latest_url"
    else
        url="https://github.com/${REPO}/releases/download/${TAG}/${tarball}"
    fi

    info "Downloading $url"
    tmp="$(mktemp -t superset-install.XXXXXX)"
    if ! http_status=$(curl -fsSL -w '%{http_code}' -o "$tmp" "$url"); then
        if [ "$fallback_latest" = true ] && [ "$http_status" = "404" ] \
            && [ "$url" != "$latest_url" ]; then
            warn "Release $TAG has no CLI archive for $target; falling back to cli-latest"
            url="$latest_url"
            info "Downloading $url"
            if ! curl -fsSL -o "$tmp" "$url"; then
                rm -f "$tmp"
                error "Failed to download $url"
            fi
        else
            rm -f "$tmp"
            error "Failed to download $url"
        fi
    fi
    echo "$tmp"
}

extract_tarball() {
    tarball="$1"
    info "Extracting to $INSTALL_DIR"
    mkdir -p "$INSTALL_DIR"
    tar -xzf "$tarball" -C "$INSTALL_DIR"
    rm -f "$tarball"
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
    fallback_latest=false
    no_next_steps=false
    for arg in "$@"; do
        case "$arg" in
            --fallback-latest) fallback_latest=true ;;
            --no-next-steps)
                no_next_steps=true
                # Released hosts add clients pass only this option.
                fallback_latest=true
                ;;
        esac
    done

    printf "${BOLD}Installing Paradev CLI${RESET}\n\n"

    target="$(detect_target)"
    info "Platform: $target"

    tarball="$(download_tarball "$target")"
    extract_tarball "$tarball"

    # Verify binaries exist and are executable. Tarball already ships them
    # with +x, so this is a sanity check, not a chmod fallback.
    for bin in superset superset-host; do
        path="$INSTALL_DIR/bin/$bin"
        if [ ! -f "$path" ] || [ ! -x "$path" ]; then
            error "Expected executable file not found: $path"
        fi
    done
    # Releases before the rename ship without the `paradev` link.
    [ -e "$INSTALL_DIR/bin/paradev" ] || ln -s superset "$INSTALL_DIR/bin/paradev"

    update_path

    printf "\n${GREEN}${BOLD}Installed!${RESET}\n"
    # `paradev hosts add` signs the machine in itself, so it skips this advice.
    if [ "$no_next_steps" = true ]; then
        return
    fi
    printf "Run ${BOLD}exec \$SHELL${RESET} (or open a new terminal) to load the updated PATH.\n"
    printf "Then run ${BOLD}paradev auth login${RESET} to get started. ${BOLD}superset${RESET} still works as an alias for ${BOLD}paradev${RESET}.\n"
}

main "$@"
