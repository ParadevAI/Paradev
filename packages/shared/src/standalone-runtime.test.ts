import { afterEach, expect, test } from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	captureRuntimeForRecovery,
	discardBackup,
	installRuntime,
	isStandaloneRuntime,
	restoreBackup,
} from "./standalone-runtime";

const scratch: string[] = [];
afterEach(() => {
	for (const path of scratch.splice(0))
		rmSync(path, { recursive: true, force: true });
});
function fixture() {
	const prefix = mkdtempSync(join(tmpdir(), "paradev-runtime-"));
	scratch.push(prefix);
	const root = join(prefix, "runtime");
	function stage(version: string) {
		const path = mkdtempSync(join(prefix, "stage-"));
		writeFileSync(join(path, "version"), version);
		return path;
	}
	return { prefix, root, stage };
}
test("the installer replaces only its runtime and leaves existing backups untouched", () => {
	const { prefix, root, stage } = fixture();
	for (const name of [
		"projects",
		"runtime.bak",
		"runtime.failed",
		"runtime.backup-abcdef",
	])
		mkdirSync(join(prefix, name));
	installRuntime(root, stage("old"));
	expect(isStandaloneRuntime(root)).toBe(true);
	installRuntime(root, stage("new"));
	expect(readFileSync(join(root, "version"), "utf8")).toBe("new");
	for (const name of [
		"projects",
		"runtime.bak",
		"runtime.failed",
		"runtime.backup-abcdef",
	])
		expect(existsSync(join(prefix, name))).toBe(true);
});
test("a link cannot make the installer take over another runtime", () => {
	const { root, stage } = fixture();
	const other = fixture();
	installRuntime(other.root, other.stage("old"));
	symlinkSync(other.root, root);
	expect(isStandaloneRuntime(root)).toBe(false);
	expect(() => installRuntime(root, stage("new"))).toThrow("unmanaged");
	expect(readFileSync(join(other.root, "version"), "utf8")).toBe("old");
});
test("a changed package file blocks replacement even when the size is unchanged", () => {
	const { root, stage } = fixture();
	installRuntime(root, stage("old"));
	writeFileSync(join(root, "version"), "xyz");
	expect(() => installRuntime(root, stage("new"))).toThrow("modified");
	expect(readFileSync(join(root, "version"), "utf8")).toBe("xyz");
});
test("new files in a backup prevent deletion and rollback", () => {
	const { root, stage } = fixture();
	installRuntime(root, stage("old"));
	const backup = installRuntime(root, stage("new"), true);
	if (!backup) throw new Error("expected backup");
	writeFileSync(join(backup, "work"), "mine");
	expect(() => discardBackup(root, backup)).toThrow("modified");
	expect(() => restoreBackup(root, backup)).toThrow("modified");
	expect(readFileSync(join(backup, "work"), "utf8")).toBe("mine");
});
test("rollback preserves a failed runtime with user changes", () => {
	const { root, stage } = fixture();
	installRuntime(root, stage("old"));
	const backup = installRuntime(root, stage("new"), true);
	if (!backup) throw new Error("expected backup");
	writeFileSync(join(root, "personal"), "mine");
	const failed = restoreBackup(root, backup);
	expect(() => discardBackup(root, failed)).toThrow("modified");
	expect(readFileSync(join(failed, "personal"), "utf8")).toBe("mine");
	expect(readFileSync(join(root, "version"), "utf8")).toBe("old");
});
test("cleanup rejects a path outside the update transaction", () => {
	const { root, stage } = fixture();
	installRuntime(root, stage("original"));
	expect(() => discardBackup(root, root)).toThrow("Invalid runtime backup");
	expect(existsSync(root)).toBe(true);
});

test("the host can recover when the CLI stops between renames", () => {
	const { root, stage } = fixture();
	installRuntime(root, stage("original"));
	const recover = captureRuntimeForRecovery(root);
	renameSync(root, mkdtempSync(`${root}.backup-`));
	recover();
	expect(readFileSync(join(root, "version"), "utf8")).toBe("original");
});
