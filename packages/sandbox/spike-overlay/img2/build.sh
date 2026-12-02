#!/usr/bin/env bash
# build.sh <registry prefix> <checkout> <spike-dir> <label>: buildx builds of the environment image, logged as STEP lines.
# Docker must be logged in to VCR and a buildx builder selected. Every rebuild starts with an empty local cache,
# so only the registry cache can help, as on a fresh CI runner.
set -uo pipefail
P="$1"; CO="$2"; SP="$3"; L="$4"; CTX=/tmp/img2ctx; LOG=/tmp/img2-build.log
BASE_DIGEST=sha256:372f39eb43e859bfc53bd9abb46fb2ba960b24d5793d73595ee5eecc268c2505
REPO="$P/img2-env"; CACHE="$REPO:cache-$L"
step() { echo "STEP $L $*"; }
now() { date +%s.%N; }
since() { python3 -c "import sys,time; print(f'{time.time()-float(sys.argv[1]):.1f}')" "$1"; }

s=$(now)
docker buildx imagetools create -t "$REPO:base-$L" "$P/superset-hostsvc@$BASE_DIGEST" > "$LOG.copy" 2>&1
step "copy-base-cross-repo rc=$? ${s:+$(since "$s")}s $(grep -ciE 'mount' "$LOG.copy") mount-lines $(grep -ciE 'copying|pushing' "$LOG.copy") copy-lines"
BASE="$REPO@$BASE_DIGEST"

build() {
	local name="$1" tag="$2"; shift 2
	bash "$SP/img2/prep-context.sh" "$CO" "$CTX" "$SP" > /dev/null
	docker buildx prune -af > /dev/null 2>&1
	local s; s=$(now)
	docker buildx build --platform linux/amd64 --progress plain --network host --build-arg BASE="$BASE" \
		--output "type=image,name=$REPO:$tag,push=true,oci-mediatypes=true,compression=zstd,compression-level=3,force-compression=true" \
		"$@" "$CTX" > "$LOG.$name" 2>&1
	local rc=$? t; t=$(since "$s")
	local digest; digest=$(grep -oE 'manifest sha256:[0-9a-f]{64}' "$LOG.$name" | tail -1 | cut -d' ' -f2)
	step "$name rc=$rc ${t}s cached=$(grep -cE '^#[0-9]+ CACHED' "$LOG.$name") pushed=$(grep -cE 'pushing layer [0-9a-f]+ .*done' "$LOG.$name") digest=${digest:-none}"
	grep -E '^#[0-9]+ DONE [0-9.]+s' "$LOG.$name" | awk '{print $3}' | sort -rn | head -3 | tr '\n' ' ' | sed "s/^/STEP $L $name slowest-steps-s /"; echo
	[ $rc = 0 ] || grep -E 'ERROR|error' "$LOG.$name" | tail -3 | sed "s/^/STEP $L $name err: /"
}
CACHE_TO="type=registry,ref=$CACHE,mode=max,image-manifest=true,oci-mediatypes=true,compression=zstd,force-compression=true"
CACHE_FROM="type=registry,ref=$CACHE"

build cold "$L-cold" --cache-to "$CACHE_TO"
docker buildx build --platform linux/amd64 --progress plain --network host --build-arg BASE="$BASE" \
	--cache-to "type=registry,ref=$REPO:cache-index-$L,mode=max,oci-mediatypes=true" --output type=cacheonly "$CTX" > "$LOG.cacheindex" 2>&1
step "cache-manifest-index-format rc=$? $(grep -E 'ERROR|error:' "$LOG.cacheindex" | tail -1 | cut -c1-200)"

echo "// img2 one-line change $(date +%s)" >> "$CO/packages/shared/src/constants.ts"
build source-change "$L-src" --cache-from "$CACHE_FROM" --cache-to "$CACHE_TO"

(cd "$CO/packages/sandbox" && python3 -c '
import json; p=json.load(open("package.json")); p.setdefault("devDependencies",{})["is-number"]="7.0.0"; json.dump(p,open("package.json","w"),indent="\t"); open("package.json","a").write("\n")' \
	&& cd "$CO" && bun install --lockfile-only > /dev/null 2>&1); step "lockfile-edit rc=$? $(cd "$CO" && git diff --stat -- bun.lock | tail -1)"
build lockfile-change "$L-lock" --cache-from "$CACHE_FROM" --cache-to "$CACHE_TO"
cd "$CO" && git checkout -q -- packages/shared/src/constants.ts packages/sandbox/package.json bun.lock
