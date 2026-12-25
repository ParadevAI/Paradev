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
    tmp="$stage/archive.tar.gz"
    if [ "$TAG" = "latest" ]; then
        tag="cli-latest"
    else
        tag="$TAG"
    fi

    for release in "$tag" cli-latest; do
        base="https://github.com/${REPO}/releases/download/${release}"
        for prefix in paradev superset; do
            url="$base/$prefix-${target}.tar.gz"
            info "Downloading $url"
            if curl -fsSL -o "$tmp" "$url"; then
                echo "$tmp"
                return
            fi
        done
        [ "$release" != "cli-latest" ] || break
        warn "No CLI release ${TAG} for ${target}. Installing the latest release."
    done
    rm -f "$tmp"
    error "Failed to download the Paradev CLI for $target"
}

extract_tarball() {
    tarball="$1"
    mkdir "$stage/new"
    tar -xzf "$tarball" -C "$stage/new"
    mkdir -p "$INSTALL_DIR"
    if [ ! -f "$stage/new/lib/install.cjs" ]; then
        for path in "$INSTALL_DIR"/* "$INSTALL_DIR"/.[!.]* "$INSTALL_DIR"/..?*; do
            if [ -e "$path" ] || [ -L "$path" ]; then
                error "Older releases need a fresh install directory. Set SUPERSET_HOME to an empty directory."
            fi
        done
        tar -xkzf "$tarball" -C "$INSTALL_DIR"
        return
    fi

    legacy=""
    if [ ! -e "$INSTALL_DIR/paradev-install.json" ] && [ -e "$INSTALL_DIR/bin/superset" ]; then
        if ! printf '%s\n' "$previous" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.]+)?$'; then
            error "To verify the previous installation, pass --from-version <installed version> to the installer or choose an empty SUPERSET_HOME."
        fi
        legacy="$stage/previous"
        mkdir "$legacy"
        info "Verifying installed files against CLI $previous"
        curl -fsSL -o "$stage/previous.tar.gz" "https://github.com/${REPO}/releases/download/cli-v${previous}/superset-${target}.tar.gz"
        tar -xzf "$stage/previous.tar.gz" -C "$legacy"
        if [ ! -e "$legacy/bin/paradev" ] && [ -L "$INSTALL_DIR/bin/paradev" ]; then
            ln -s superset "$legacy/bin/paradev"
        fi
    fi
    "$stage/new/lib/node" "$stage/new/lib/install.cjs" "$INSTALL_DIR" "$stage/new" "$legacy"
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

    previous=""
    if [ "${1:-}" = "--from-version" ]; then
        previous="${2:?missing previous version}"
        shift 2
    fi
    mkdir -p "$(dirname "$INSTALL_DIR")"
    stage="$(mktemp -d "${INSTALL_DIR%/}.install-XXXXXX")"
    trap 'rm -rf "$stage"' EXIT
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
    if [ "${1:-}" = "--no-next-steps" ]; then
        return
    fi
    printf "Run ${BOLD}exec \$SHELL${RESET} (or open a new terminal) to load the updated PATH.\n"
    printf "Then run ${BOLD}paradev auth login${RESET} to get started. ${BOLD}superset${RESET} still works as an alias for ${BOLD}paradev${RESET}.\n"
}

main "$@"
