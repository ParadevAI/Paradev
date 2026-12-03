#!/usr/bin/env bash
# build.sh <repo> [docker build flags]: pushes <repo>:1x1600, :3x1600 and :8x600 (ubuntu:24.04 plus random-data layers, zstd, each layer < 2 GiB).
# Log in first: vercel vcr login docker
set -euo pipefail
cd "$(dirname "$0")"
for f in Dockerfile.*; do
	t0=$(date +%s)
	docker buildx build -f "$f" --platform linux/amd64 "${@:2}" \
		--output "type=image,name=$1:${f#Dockerfile.},push=true,oci-mediatypes=true,compression=zstd,compression-level=3,force-compression=true" . >&2
	echo "${f#Dockerfile.} pushed in $(($(date +%s) - t0)) s"
done
