#!/usr/bin/env bash
# index-links.sh <workdir> <pnpm-bin>: as root. Hard links from a lower (like the golden's caches) under index=on and index=off.
set -uo pipefail
W="$1"; PNPM="$2"
BASE_OPTS="redirect_dir=on,metacopy=on,xino=auto"
L="$W/lower"
say() { printf '%s\n' "$*"; }
ino() { stat -c '%i nlink=%h size=%s' "$1"; }

build_lower() {
	rm -rf "$L"; mkdir -p "$L/proj-bun" "$L/proj-pnpm" "$L/src-repo"
	local pkg='{"name":"p","version":"1.0.0","dependencies":{"lodash":"4.17.21","react":"18.3.1","typescript":"5.6.3","esbuild":"0.24.0"}}'
	echo "$pkg" > "$L/proj-bun/package.json"; echo "$pkg" > "$L/proj-pnpm/package.json"
	(cd "$L/proj-bun" && BUN_INSTALL_CACHE_DIR="$L/bun-cache" bun install --backend=hardlink >/dev/null 2>&1) || say "lower bun install failed"
	(cd "$L/proj-pnpm" && "$PNPM" install --store-dir "$L/pnpm-store" --package-import-method hardlink >/dev/null 2>&1) || say "lower pnpm install failed"
	(cd "$L/src-repo" && git init -q && for i in $(seq 1 200); do echo "$i" > "f$i"; done && git add . && git -c user.name=t -c user.email=t@x commit -qm init)
	git clone -q "$L/src-repo" "$L/repo"
	say "lower: bun lodash/package.json $(ino "$L/proj-bun/node_modules/lodash/package.json"); pnpm lodash/package.json $(ino "$(readlink -f "$L/proj-pnpm/node_modules/lodash")/package.json")"
	say "lower: git objects with nlink>1: $(find "$L/repo/.git/objects" -type f -links +1 | wc -l)"
}

run_mode() {
	local mode="$1" M="$W/m-$1" U="$W/u-$1"
	umount -l "$M" "$U" 2>/dev/null; rm -rf "$M" "$U" "$W/u-$1.img"; mkdir -p "$M" "$U"
	truncate -s 8G "$W/u-$1.img"; mkfs.ext4 -q -F "$W/u-$1.img"; mount -o loop,noatime,nodelalloc "$W/u-$1.img" "$U"; mkdir -p "$U/upper" "$U/work"
	mount -t overlay overlay -o "lowerdir=$L,upperdir=$U/upper,workdir=$U/work,$BASE_OPTS,index=$mode" "$M" || { say "[$mode] mount failed"; return; }
	say "== index=$mode"
	local nb="$M/proj-bun/node_modules/lodash/package.json" cb
	cb=$(find "$M/bun-cache" -samefile "$nb" 2>/dev/null | head -1)
	say "[$mode] before: node_modules $(ino "$nb") | cache twin: ${cb:+$(ino "$cb")}${cb:-none found by inode}"
	cb=${cb:-$(find "$M/bun-cache" -path '*lodash*' -name package.json | head -1)}
	echo '//x' >> "$nb"
	say "[$mode] after modify via node_modules: node_modules $(ino "$nb") | cache $(ino "$cb") | cache sees change: $(tail -c 4 "$cb" | grep -q x && echo yes || echo no)"
	say "[$mode] upper after one modify: $(du -sk "$U/upper" | cut -f1) KiB, work/index entries $(ls "$U/work/index" 2>/dev/null | wc -l)"

	cd "$M/proj-bun" || return
	rm -rf node_modules; local s=$SECONDS
	BUN_INSTALL_CACHE_DIR="$M/bun-cache" bun install --backend=hardlink > /tmp/idx-bun.log 2>&1; say "[$mode] bun reinstall exit=$? $((SECONDS - s))s"
	BUN_INSTALL_CACHE_DIR="$M/bun-cache" bun install --backend=hardlink 2>&1 | tail -1 | sed "s/^/[$mode] bun again: /"
	say "[$mode] bun require: $(bun -e "console.log(require('lodash').VERSION, require('esbuild').version)" 2>&1 | tail -1)"
	say "[$mode] bun nlink: node_modules $(ino node_modules/lodash/lodash.js) | cache $(ino "$(find "$M/bun-cache" -path '*lodash*' -name lodash.js | head -1)")"
	say "[$mode] upper after bun reinstall: $(du -sk "$U/upper" | cut -f1) KiB, index entries $(ls "$U/work/index" 2>/dev/null | wc -l)"

	cd "$M/proj-pnpm" || return
	rm -rf node_modules; s=$SECONDS
	"$PNPM" install --offline --store-dir "$M/pnpm-store" --package-import-method hardlink > /tmp/idx-pnpm.log 2>&1; say "[$mode] pnpm reinstall exit=$? $((SECONDS - s))s"
	"$PNPM" install --offline --store-dir "$M/pnpm-store" --package-import-method hardlink 2>&1 | grep -E "Already up to date|Done|ERR" | head -1 | sed "s/^/[$mode] pnpm again: /"
	say "[$mode] pnpm require: $(node -e "console.log(require('lodash').VERSION, require('esbuild').version)" 2>&1 | tail -1)"
	say "[$mode] pnpm store verify: $("$PNPM" store status --store-dir "$M/pnpm-store" 2>&1 | tail -1)"
	say "[$mode] upper after pnpm reinstall: $(du -sk "$U/upper" | cut -f1) KiB, index entries $(ls "$U/work/index" 2>/dev/null | wc -l)"

	cd "$M/repo" || return
	echo change >> f1
	say "[$mode] git status: $(git status --porcelain | tr '\n' ' ')| fsck: $(git fsck 2>&1 | wc -l) lines"
	git -c user.name=t -c user.email=t@x commit -qam c && git gc -q 2>&1 | head -2
	say "[$mode] git after commit+gc: status '$(git status --porcelain)' fsck $(git fsck 2>&1 | wc -l) lines, log $(git log --oneline | wc -l)"
	say "[$mode] du of overlay view (apparent vs used): $(du -sk --apparent-size "$M" | cut -f1) / $(du -sk "$M" | cut -f1) KiB; lower alone: $(du -sk "$L" | cut -f1) KiB"
	cd /
	umount "$M"
	if mount -t overlay overlay -o "lowerdir=$L,upperdir=$U/upper,workdir=$U/work,$BASE_OPTS,index=$mode" "$M"; then
		say "[$mode] remount same opts: ok, require: $(cd "$M/proj-bun" && bun -e "console.log(require('lodash').VERSION)" 2>&1 | tail -1)"
		umount "$M"
	else say "[$mode] remount same opts: FAILED"; fi
	local other; [ "$mode" = on ] && other=off || other=on
	if mount -t overlay overlay -o "lowerdir=$L,upperdir=$U/upper,workdir=$U/work,$BASE_OPTS,index=$other" "$M" 2>/tmp/idx-flip.err; then
		say "[$mode] remount with index=$other: ok ($(dmesg 2>/dev/null | tail -1 | cut -c1-120))"; umount "$M"
	else say "[$mode] remount with index=$other: FAILED $(cat /tmp/idx-flip.err) $(dmesg 2>/dev/null | grep -i overlayfs | tail -1 | cut -c1-160)"; fi
	umount "$U"
}

build_lower
run_mode on
run_mode off
