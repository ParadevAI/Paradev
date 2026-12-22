import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	renderContractShell,
	SANDBOX_PATHS,
} from "@superset/shared/sandbox/contract";

const overlayRoot = await Bun.file(
	join(import.meta.dir, "../bundle/rootfs/usr/local/bin/superset-overlay-root"),
).text();

const CONVERT = overlayRoot.slice(
	overlayRoot.indexOf("refuse() {"),
	overlayRoot.indexOf("\n# The firewall's CA"),
);

const hasRoot =
	process.platform === "linux" &&
	existsSync("/dev/loop-control") &&
	spawnSync("sudo", ["-n", "true"]).status === 0;

/** Runs `body` as root with a fresh ext4 drive mounted at $DRIVE; `make_image` writes an old drive's upper.img with its journal not yet replayed, as a stop leaves it. */
function onDrive(body: string, driveMb = 128) {
	const dir = mkdtempSync(join(tmpdir(), "ovl-convert-"));
	const run = spawnSync(
		"sudo",
		[
			"-n",
			"bash",
			"-c",
			`set -euo pipefail
d=${dir}
DRIVE="$d/drive" ROOT="$d/drive/root" STATE="$d/state" SUPERSET_BOOT_LOG="$d/boot.log"
trap 'for m in "$d/merged" "$STATE/image" "$d/build" "$DRIVE"; do umount "$m" 2> /dev/null || :; done; rm -rf "$d"/*' EXIT
mkdir -p "$DRIVE" "$d/build" "$d/merged" "$d/lower/etc/opq"
truncate -s ${driveMb}M "$d/drive.img"; mkfs.ext4 -q "$d/drive.img"; mount -o loop "$d/drive.img" "$DRIVE"
${CONVERT}
yn() { [ "$@" ] && echo yes || echo no; }
convert() { set +e; ( set -e; convert_upper_image ); echo "status=$?"; set -e; }
xattr() { python3 -I -c 'import os, sys; print(os.getxattr(sys.argv[1], sys.argv[2]).decode())' "$@"; }
make_image() {
	truncate -s 64M "$d/build.img"; mkfs.ext4 -q "$d/build.img"; mount -o loop "$d/build.img" "$d/build"
	local u="$d/build/upper/etc"
	mkdir -p "$u/opq" "$d/build/work/work" "$d/build/trash/tmp.1"
	printf new > "$u/f"; chown 1000:1000 "$u/f"; chmod 640 "$u/f"
	python3 -I -c 'import os, sys; os.setxattr(sys.argv[1], "user.tag", b"kept"); os.setxattr(sys.argv[2], "trusted.overlay.opaque", b"y")' "$u/f" "$u/opq"
	mknod "$u/gone" c 0 0; ln -s f "$u/link"; ln "$u/f" "$u/hard"; printf old > "$d/build/trash/tmp.1/x"
	"$@"
	sync -f "$d/build"; cp --sparse=always "$d/build.img" "$DRIVE/upper.img"; umount "$d/build"
}
state() {
	local u="$ROOT/upper/etc"
	echo "image=$(yn -e "$DRIVE/upper.img") tmp=$(yn -e "$ROOT.new") mounted=$(mountpoint -q "$STATE/image" && echo yes || echo no)"
	[ -d "$ROOT" ] || return 0
	echo "root: $(ls -A "$ROOT" | xargs) etc: $(ls -A "$u" | xargs)"
	echo "f: $(cat "$u/f") $(stat -c '%a %u:%g %h' "$u/f") tag=$(xattr "$u/f" user.tag) hard=$(yn "$u/f" -ef "$u/hard") link=$(readlink "$u/link")"
	echo "gone: $(stat -c '%F %t:%T' "$u/gone") opq: $(xattr "$u/opq" trusted.overlay.opaque)"
	printf old > "$d/lower/etc/f"; printf x > "$d/lower/etc/gone"; printf x > "$d/lower/etc/opq/hidden"
	mount -t overlay overlay -o "lowerdir=$d/lower,upperdir=$ROOT/upper,workdir=$ROOT/work,redirect_dir=off,index=off,metacopy=off,xino=off" "$d/merged"
	echo "merged: f=$(cat "$d/merged/etc/f") gone=$(yn -e "$d/merged/etc/gone") opq=[$(ls -A "$d/merged/etc/opq")]"
	umount "$d/merged"
}
${body}
echo "log: $(cut -d' ' -f2 "$SUPERSET_BOOT_LOG" 2> /dev/null | xargs)"`,
		],
		{ encoding: "utf8" },
	);
	return {
		status: run.status,
		lines: run.stdout.trim().split("\n"),
		stderr: run.stderr,
	};
}

const CONVERTED = [
	"image=no tmp=no mounted=no",
	"root: upper work etc: f gone hard link opq",
	"f: new 640 1000:1000 2 tag=kept hard=yes link=f",
	"gone: character special file 0:0 opq: y",
	"merged: f=new gone=no opq=[]",
];

describe.skipIf(!hasRoot)("an old drive's upper.img, on real mounts", () => {
	test("moves into a directory upper with owners, modes, xattrs, hard links, whiteouts and opaque dirs, and the overlay over it reads as before", () => {
		expect(onDrive("make_image\nconvert\nstate").lines).toEqual([
			"status=0",
			...CONVERTED,
			"log: overlay.image.converted",
		]);
	});

	const killedAt = (command: string) =>
		`( ${command}() { command ${command} "$@"; kill -9 $BASHPID; }; convert_upper_image ) || echo "first=$?"`;
	test.each([
		["after the copy, with the image still mounted", killedAt("rsync")],
		[
			"after the copy, and the box restarted",
			`${killedAt("rsync")}; umount "$STATE/image"`,
		],
		["after the rename, before the image is deleted", killedAt("mv")],
		[
			"halfway through the copy, with a torn file left",
			'mkdir -p "$ROOT.new/upper/etc"; printf "\\0\\0" > "$ROOT.new/upper/etc/f"; : > "$ROOT.new/upper/etc/junk"; echo first=137',
		],
	])("killed %s, the next boot finishes the move", (_, interrupt) => {
		expect(onDrive(`make_image\n${interrupt}\nconvert\nstate`).lines).toEqual([
			"first=137",
			"status=0",
			...CONVERTED,
			"log: overlay.image.converted",
		]);
	});

	test("an image with no upper directory is an empty upper", () => {
		const run = onDrive(`make_image rm -rf "$d/build/upper"
convert
(cd "$DRIVE"; shopt -s nullglob; echo * root/* root/upper/*)`);
		expect(run.lines).toEqual([
			"status=0",
			"lost+found root root/upper root/work",
			"log: overlay.image.converted",
		]);
	});

	test.each([
		[
			"mount",
			"a damaged image",
			`make_image; dd if=/dev/zero of="$DRIVE/upper.img" bs=64k count=1 conv=notrunc status=none`,
		],
		["read", "an unreadable upper", "make_image; du() { return 1; }"],
		[
			"space",
			"a drive without room for the copy",
			`make_image dd if=/dev/urandom of="$d/build/upper/big" bs=1M count=40 status=none`,
		],
		["copy", "a copy that fails", "make_image; rsync() { return 23; }"],
		[
			"verify",
			"a dry run that fails and prints nothing",
			`make_image; rsync() { [ "$1" != -aHAXSni ] || return 23; command rsync "$@"; }`,
		],
		[
			"verify",
			"a copy that lost a whiteout",
			`make_image; rsync() { command rsync "$@"; [ "$1" = -aHAXSni ] || rm "$ROOT.new/upper/etc/gone"; }`,
		],
	])("the boot is refused at %s for %s, and the image stays", (step, _, setup) => {
		const run = onDrive(
			`${setup}
convert
state
ls -A "$DRIVE" | xargs`,
			64,
		);
		expect(run.lines).toEqual([
			"status=1",
			"image=yes tmp=no mounted=no",
			"lost+found upper.img",
			`log: overlay.image.refused.${step}`,
		]);
		expect(run.stderr).toContain(`${step} failed (`);
	});
});

test("a drive without upper.img converts nothing and logs nothing", () => {
	const d = mkdtempSync(join(tmpdir(), "ovl-convert-"));
	const run = spawnSync(
		"bash",
		[
			"-c",
			`set -euo pipefail\nDRIVE=${d} ROOT=${d}/root STATE=${d}/state SUPERSET_BOOT_LOG=${d}/log\n${CONVERT}\nconvert_upper_image\nls -A ${d}`,
		],
		{ encoding: "utf8" },
	);
	expect([run.status, run.stdout]).toEqual([0, ""]);
});

test("the box mounts the upper directory that the template seal scrubs", () => {
	const paths = overlayRoot.slice(
		overlayRoot.indexOf("\nDRIVE="),
		overlayRoot.indexOf("\nrefuse() {"),
	);
	const run = spawnSync(
		"bash",
		["-c", `set -eu\n${renderContractShell()}\n${paths}\nprintf %s "$UPPER"`],
		{ encoding: "utf8" },
	);
	expect(run.stdout).toBe(`${SANDBOX_PATHS.driveOverlay}/upper`);
});
