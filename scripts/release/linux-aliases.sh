#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob

case ${1:-} in
  stable) channel=latest; label= ;;
  canary) channel=canary; label=-Canary ;;
  *) echo "Usage: $0 stable|canary" >&2; exit 2 ;;
esac

packages=(*.pkg.tar.zst)
(( ${#packages[@]} == 0 )) || { echo "Arch packages belong in the signed repository" >&2; exit 1; }

for arch in x86_64 arm64; do
  images=(*-"$arch".AppImage)
  [[ ${#images[@]} == 1 ]] || { echo "Expected one $arch AppImage" >&2; exit 1; }
  for brand in Paradev Superset; do
    cp "${images[0]}" "$brand$label-$arch.AppImage"
  done

  suffix=linux
  if [[ $arch == arm64 ]]; then suffix=linux-arm64; fi
  manifests=(*-"$suffix".yml)
  (( ${#manifests[@]} > 0 )) || { echo "Missing $suffix manifest" >&2; exit 1; }
  for target in "$channel" latest; do
    manifest=$target-$suffix.yml
    if [[ ! -f $manifest ]]; then cp "${manifests[0]}" "$manifest"; fi
    grep -Fq -- "${images[0]}" "$manifest"
  done
done
