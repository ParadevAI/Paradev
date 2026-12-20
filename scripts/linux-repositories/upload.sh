#!/usr/bin/env bash
set -euo pipefail
[[ $1 == stable || $1 == canary ]]
src=$2/$1
dest=s3://${LINUX_PACKAGE_BUCKET:?}
if [[ ${USE_CDN:-} == true ]]; then
  : "${AWS_ENDPOINT_URL_S3:?}" "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"
  dest=$dest/linux
fi
dest=$dest/$1
test -s "$src/apt/dists/$1/InRelease"
test -s "$src/paradev-flake.tar.gz"
for arch in x86_64 aarch64; do
  test -s "$src/rpm/$arch/repodata/repomd.xml.asc"
  test -s "$src/arch/$arch/"*.db.sig
done

# Older cached indexes and pinned flakes still need their versioned files.
upload() {
  aws s3 cp --only-show-errors --recursive "$src/" "$dest/" "$@"
}
upload --exclude 'apt/dists/*' --exclude 'rpm/*/repodata/*' \
  --exclude 'arch/*/*.db*' --exclude 'arch/*/*.files*' --exclude 'aur/*' --exclude 'paradev-flake.tar.gz'
upload --exclude '*' --include 'apt/dists/*/main/*' --include 'rpm/*/repodata/*' \
  --exclude '*/repomd.xml*' --cache-control 'no-cache'
upload --exclude '*' --include '*/Release*' --include '*/repomd.xml.asc' \
  --include 'arch/*/*.db.sig' --include 'arch/*/*.files.sig' --cache-control 'no-cache'
upload --exclude '*' --include '*/InRelease' --include '*/repomd.xml' \
  --include 'arch/*/*.db' --include 'arch/*/*.files' --include 'aur/*' --include 'paradev-flake.tar.gz' --cache-control 'no-cache'
