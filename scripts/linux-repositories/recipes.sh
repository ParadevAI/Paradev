#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob

fail() { echo "$*" >&2; exit 1; }
[[ $# == 4 ]] || fail "Usage: $0 stable|canary ARTIFACTS OUTPUT HTTPS_BASE_URL"
channel=$1
artifacts=$(realpath -e "$2")
repo=$(realpath -m "$3")/$channel
root=${4%/}
[[ $root =~ ^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._-]+)*$ ]] || fail "Invalid repository base URL"
case $channel in
  stable) name=paradev ;;
  canary) name=paradev-canary ;;
  *) fail "Invalid channel" ;;
esac
files=("$artifacts/$name-bin-"*-1-x86_64.pkg.tar.zst)
(( ${#files[@]} == 1 )) || fail "Expected one x86_64 Arch package"
version=${files[0]#"$artifacts/$name-bin-"}
version=${version%-1-x86_64.pkg.tar.zst}
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(\.canary\.[0-9]+)?$ ]] || fail "Invalid version"
if [[ $channel == canary ]]; then
  [[ $version == *.canary.* ]] || fail "Expected a canary build"
else
  [[ $version != *.canary.* ]] || fail "Expected a stable build"
fi

mkdir -p "$repo"/{arch,aur}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R "$(dirname "$0")/nix" "$work/paradev"
sources='{}'
for arch in x86_64 aarch64; do
  file=$name-bin-$version-1-$arch.pkg.tar.zst
  archive=$artifacts/$file
  info=$(bsdtar -xOf "$archive" .PKGINFO)
  for field in "arch = $arch" "pkgname = $name-bin" "pkgver = $version-1"; do
    grep -Fxq "$field" <<<"$info" || fail "Expected $field in $file"
  done
  dependencies=$(sed -n 's/^depend = //p' <<<"$info" | paste -sd ' ')
  [[ $dependencies =~ ^[a-z0-9.+\ -]+$ ]] || fail "Unexpected Arch dependencies"
  [[ ${depends:=$dependencies} == "$dependencies" ]] || fail "Arch dependencies differ"
  mkdir -p "$repo/arch/$arch"
  cp "$archive" "$repo/arch/$arch/"
  hash=$(sha256sum "$archive")
  url=$root/$channel/arch/$arch/$file
  sources=$(jq --arg key "$arch-linux" --arg url "$url" --arg hash "${hash%% *}" \
    '.[$key] = {url: $url, sha256: $hash}' <<<"$sources")
  printf "source_%s=('%s')\nsha256sums_%s=('%s')\n" "$arch" "upstream-$file::$url" "$arch" "${hash%% *}" >> "$work/sources"
done

jq -n --arg name "$name" --arg version "$version" --argjson sources "$sources" \
  '{name: $name, version: $version, sources: $sources}' > "$work/paradev/release.json"
mkdir -p "$repo/nix"
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner \
  -C "$work" -czf "$work/flake.tar.gz" paradev
hash=$(sha256sum "$work/flake.tar.gz")
mv "$work/flake.tar.gz" "$repo/nix/$name-$version-${hash%% *}.tar.gz"

cat > "$repo/aur/PKGBUILD" <<PKGBUILD
pkgname=$name-bin
pkgver=$version
pkgrel=1
pkgdesc='Paradev desktop IDE for coding agents'
arch=('x86_64' 'aarch64')
url='https://paradev.com'
license=('MIT')
depends=($depends)
provides=('$name')
conflicts=('$name')
options=('!strip' '!debug')
$(cat "$work/sources")

package() {
  cp -a --no-preserve=ownership opt usr "\$pkgdir/"
}
PKGBUILD
