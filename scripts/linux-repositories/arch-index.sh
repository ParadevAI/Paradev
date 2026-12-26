#!/usr/bin/env bash
set -euo pipefail
case $1 in
  stable) name=paradev ;;
  canary) name=paradev-canary ;;
  *) exit 1 ;;
esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
for arch in x86_64 aarch64; do
  dir=$2/$arch
  mkdir "$work/$arch"
  repo-add "$work/$arch/$name.db.tar.gz" "$dir/$name-bin-"*.pkg.tar.zst
  for index in db files; do
    install -m644 "$work/$arch/$name.$index.tar.gz" "$dir/$name.$index"
  done
done
