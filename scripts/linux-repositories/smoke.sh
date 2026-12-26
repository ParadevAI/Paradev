#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob

if [[ ! -e /.dockerenv && ! -e /run/.containerenv ]]; then
  echo "Package installation tests require a disposable container" >&2
  exit 1
fi

case ${1:-} in
  stable) package=paradev ;;
  canary) package=paradev-canary ;;
  *) echo "Usage: $0 stable|canary ARTIFACTS" >&2; exit 1 ;;
esac
artifacts=$(realpath -e "$2")
launcher=/usr/bin/$package-desktop
# shellcheck source=/dev/null
source /etc/os-release
case $ID in
  ubuntu|debian)
    marker=deb
    files=("$artifacts"/*.deb)
    ;;
  fedora|opensuse-tumbleweed)
    marker=rpm
    files=("$artifacts"/*.rpm)
    ;;
  arch)
    marker=pacman
    package+=-bin
    files=("$artifacts"/*.pkg.tar.zst)
    ;;
  *) echo "Unsupported distribution $ID" >&2; exit 1 ;;
esac
if (( ${#files[@]} != 1 )); then
  echo "Expected one $marker package for $ID, found ${#files[@]}" >&2
  exit 1
fi
file=${files[0]}

case $marker in
  deb)
    export DEBIAN_FRONTEND=noninteractive
    apt-get update
    apt-get install -y --no-install-recommends "$file"
    dpkg -i "$file"
    desktop=$(dpkg-query -L "$package" | grep -E '^/usr/share/applications/[^/]+\.desktop$')
    ;;
  rpm)
    if [[ $ID == fedora ]]; then
      dnf -y --setopt=install_weak_deps=False install "$file"
    else
      zypper --non-interactive install --no-recommends --allow-unsigned-rpm "$file"
    fi
    rpm -U --replacepkgs "$file"
    desktop=$(rpm -ql "$package" | grep -E '^/usr/share/applications/[^/]+\.desktop$')
    ;;
  pacman)
    pacman -Syu --noconfirm
    pacman -U --noconfirm "$file"
    pacman -U --noconfirm "$file"
    desktop=$(pacman -Qlq "$package" | grep -E '^/usr/share/applications/[^/]+\.desktop$')
    ;;
esac

test -x "$launcher"
test -s "$desktop"
executable=$(realpath -e "$launcher")
app=$(dirname "$executable")
test "$(cat "$app/resources/package-type")" = "$marker"
modules=$app/resources/app.asar.unpacked/node_modules
for binary in "$executable" \
  "$modules/native-keymap/build/Release/keymapping.node" \
  "$modules/better-sqlite3/build/Release/better_sqlite3.node" \
  "$modules/node-pty/build/Release/pty.node"; do
  dependencies=$(ldd "$binary")
  if [[ $dependencies == *"not found"* ]]; then
    echo "Missing dependencies for $binary" >&2
    echo "$dependencies" >&2
    exit 1
  fi
done
"$app/resources/resources/bin/superset" --version
"$app/resources/resources/bin/pdev/pdev" --version

case $marker in
  deb) apt-get purge -y "$package" ;;
  rpm) rpm -e "$package" ;;
  pacman) pacman -R --noconfirm "$package" ;;
esac
test ! -L "$launcher"
test ! -e "$launcher"
test ! -e "$desktop"
test ! -e "$app/superset"
