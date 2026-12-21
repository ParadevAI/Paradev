#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

tag=$1
artifacts=$2
receipt=$3
id=$4
[[ $id =~ ^[1-9][0-9]*$ ]]
mkdir "$receipt"
printf '%s\n' "$tag" > "$receipt/tag"
printf '%s\n' "$id" > "$receipt/id"
(cd "$artifacts" && sha256sum -- *.deb *.rpm *.pkg.tar.zst) | sort -k2 > "$receipt/packages.sha256"
test "$(wc -l < "$receipt/packages.sha256")" = 6
