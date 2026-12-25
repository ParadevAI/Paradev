import { afterEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readlinkSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	currentRelease,
	installBundle,
	installRootFromExecPath,
	rollbackRelease,
	writeReleaseManifest,
} from "./install-bundle";

const scratch: string[] = [];
function fixture() {
	const dir = mkdtempSync(join(tmpdir(), "versioned cli-"));
	scratch.push(dir);
	const root = join(dir, "superset");
	mkdirSync(root);
	function stage(version: string) {
		const path = mkdtempSync(join(dir, "stage-"));
		for (const name of ["bin", "lib", "share"]) mkdirSync(join(path, name));
		for (const file of [
			"bin/superset",
			"bin/superset-host",
			"lib/node",
			"lib/host-service.js",
			"lib/pty-daemon.js",
		])
			writeFileSync(join(path, file), version, { mode: 0o755 });
		symlinkSync("superset", join(path, "bin/paradev"));
		writeReleaseManifest(path, version);
		return path;
	}
	return { root, stage };
}

afterEach(() => {
	for (const dir of scratch.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

test("all launchers switch together and rollback leaves projects and backups in place", () => {
	const { root, stage } = fixture();
	const extra = [
		join(root, "projects"),
		join(root, "lib"),
		join(root, ".git"),
		`${root}.bak`,
		`${root}.failed`,
	];
	for (const dir of extra) {
		mkdirSync(dir);
		writeFileSync(join(dir, "work"), "private");
	}
	const first = installBundle(root, stage("1.0.0"));
	const cli = join(root, "bin/superset");
	const old = statSync(cli).ino;
	const second = installBundle(root, stage("1.1.0"), "1.1.0");
	expect(installRootFromExecPath(join(first, "lib/node"))).toBe(root);
	expect(currentRelease(root)).toBe(second);
	expect(readlinkSync(join(root, "bin/paradev"))).toBe("superset");
	for (const name of ["superset", "paradev", "superset-host"])
		expect(readFileSync(join(root, "bin", name), "utf8")).toBe("1.1.0");
	writeFileSync(join(root, "bin/personal"), "during restart");
	rollbackRelease(root, first);
	expect(statSync(cli).ino).toBe(old);
	expect(readFileSync(join(root, "bin/personal"), "utf8")).toBe(
		"during restart",
	);
	for (const dir of extra)
		expect(readFileSync(join(dir, "work"), "utf8")).toBe("private");
});

test("migration preserves the old launchers and leaves legacy libraries alone", () => {
	const { stage } = fixture();
	const root = stage("1.0.0");
	writeFileSync(join(root, "lib/personal"), "keep");
	installBundle(root, stage("1.1.0"), undefined, { legacy: stage("1.0.0") });
	expect(readFileSync(join(root, "lib/pty-daemon.js"), "utf8")).toBe("1.1.0");
	expect(
		readFileSync(join(root, ".paradev-cli/legacy/pty-daemon.js"), "utf8"),
	).toBe("1.0.0");
	expect(readFileSync(join(root, ".paradev-cli/legacy/superset"), "utf8")).toBe(
		"1.0.0",
	);
	expect(readFileSync(join(root, "lib/node"), "utf8")).toBe("1.0.0");
	expect(readFileSync(join(root, "lib/personal"), "utf8")).toBe("keep");
	expect(readFileSync(join(root, "bin/paradev"), "utf8")).toBe("1.1.0");
});

test("a damaged or mismatched download cannot move the active link", () => {
	const { root, stage } = fixture();
	const first = installBundle(root, stage("1.0.0"));
	const next = stage("1.1.0");
	expect(() => installBundle(root, next, "1.2.0")).toThrow(/Expected CLI/);
	rmSync(join(next, "lib/node"));
	expect(() => installBundle(root, next)).toThrow(/incomplete/);
	expect(currentRelease(root)).toBe(first);
});

test.each([
	"bin",
	".paradev-cli",
])("refuses to write through a %s symlink", (name) => {
	const { root, stage } = fixture();
	const personal = join(root, "personal");
	mkdirSync(personal);
	symlinkSync(personal, join(root, name));
	expect(() => installBundle(root, stage("1.0.0"))).toThrow(/directory/);
	expect(existsSync(join(personal, "current"))).toBe(false);
	expect(existsSync(join(personal, "superset"))).toBe(false);
});

test("an unrelated executable is never replaced on a fresh install", () => {
	const { root, stage } = fixture();
	mkdirSync(join(root, "bin"));
	const path = join(root, "bin/superset");
	writeFileSync(path, "personal", { mode: 0o755 });
	expect(() => installBundle(root, stage("1.0.0"))).toThrow(/Refusing/);
	expect(readFileSync(path, "utf8")).toBe("personal");
});

function installWithNode(root: string, staged: string, busy?: string) {
	return execFileSync(
		"node",
		[
			"--experimental-strip-types",
			"--input-type=module",
			"-e",
			`
 import { installBundle, pinRelease } from "./install-bundle.ts";
 const [root, staged, busy] = process.argv.slice(1);
 if (busy) pinRelease(busy);
 console.log(installBundle(root, staged));
 `,
			root,
			staged,
			...(busy ? [busy] : []),
		],
		{ cwd: import.meta.dirname, encoding: "utf8" },
	).trim();
}

test("repeated installs prune only unmodified, unused releases older than the rollback version", () => {
	const { root, stage } = fixture();
	const modified = installBundle(root, stage("1.0.0"));
	writeFileSync(join(modified, "work"), "untracked");
	const busy = installBundle(root, stage("1.0.1"));

	const unused = installBundle(root, stage("1.0.2"));
	const previous = installBundle(root, stage("1.0.3"));
	const current = installWithNode(root, stage("1.0.3"), join(busy, "lib/node"));
	expect(current).not.toBe(previous);
	expect(existsSync(previous)).toBe(true);
	expect(existsSync(unused)).toBe(false);
	expect(existsSync(join(busy, "bin/superset"))).toBe(true);
	expect(readFileSync(join(modified, "work"), "utf8")).toBe("untracked");
	expect(() => rollbackRelease(root, modified)).toThrow(/Modified/);
	expect(() => rollbackRelease(root, join(root, "projects"))).toThrow(
		/Invalid/,
	);
	expect(currentRelease(root)).toBe(current);
	installWithNode(root, stage("1.0.4"));
	expect(existsSync(busy)).toBe(false);
});

test("a non-executable bundle cannot become current", () => {
	const { root, stage } = fixture();
	const first = installBundle(root, stage("1.0.0"));
	const next = stage("1.1.0");
	chmodSync(join(next, "bin/superset"), 0o644);
	expect(() => installBundle(root, next)).toThrow();
	expect(currentRelease(root)).toBe(first);
});

test("a locally edited legacy launcher blocks migration", () => {
	const { stage } = fixture();
	const root = stage("1.0.0");
	writeFileSync(join(root, "bin/superset-host"), "custom");
	expect(() =>
		installBundle(root, stage("1.1.0"), undefined, { legacy: stage("1.0.0") }),
	).toThrow(/Refusing/);
	expect(readFileSync(join(root, "bin/superset-host"), "utf8")).toBe("custom");
	expect(existsSync(join(root, ".paradev-cli/current"))).toBe(false);
});

test("an orphaned installer cannot switch the active release", () => {
	const { root, stage } = fixture();
	const first = installBundle(root, stage("1.0.0"));
	expect(() =>
		installBundle(root, stage("1.1.0"), "1.1.0", { cliPid: -1 }),
	).toThrow(/cancelled/);
	expect(currentRelease(root)).toBe(first);
});
