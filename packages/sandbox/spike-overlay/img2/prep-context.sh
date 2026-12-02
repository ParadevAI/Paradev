#!/usr/bin/env bash
# prep-context.sh <checkout> <ctx> <spike-dir>: the build context. src/ = the checkout without node_modules;
# manifests/ = only what bun install reads, so the dependency layers are keyed on the lockfile alone.
set -euo pipefail
CO="$1"; CTX="$2"; SP="$3"
rm -rf "$CTX"; mkdir -p "$CTX/src" "$CTX/manifests"
tar -C "$CO" --exclude=node_modules -cf - . | tar -C "$CTX/src" -xf -
(cd "$CO" && git ls-files -z -- 'package.json' '*/package.json' bun.lock bunfig.toml 'patches/*' .npmrc .bun-version 2>/dev/null \
	| xargs -0 -I{} sh -c 'mkdir -p "$1/manifests/$(dirname "{}")" && cp -p "{}" "$1/manifests/{}"' _ "$CTX")
cp "$SP/img2/split.py" "$SP/img2/Dockerfile" "$SP/wake/patch-boot.py" "$CTX/"
cp "$SP/wake/superset-overlay-root.timed-noindex" "$CTX/spike-ovl"
printf 'src/node_modules\n' > "$CTX/.dockerignore"
echo "context: src $(du -sh "$CTX/src" | cut -f1), manifests $(find "$CTX/manifests" -type f | wc -l) files"
