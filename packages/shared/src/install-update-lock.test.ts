import { afterEach, expect, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { acquireInstallUpdateLock } from "./install-update-lock";

const dirs: string[] = [];
function root() {
	const dir = mkdtempSync(join(tmpdir(), "install-lock-"));
	dirs.push(dir);
	return dir;
}
afterEach(() => {
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
});
test("serializes updates across all hosts sharing one install", () => {
	const path = root();
	const release = acquireInstallUpdateLock(path);
	expect(() => acquireInstallUpdateLock(path)).toThrow("Install update locked");
	release();
	const next = acquireInstallUpdateLock(path);
	next();
	expect(existsSync(join(path, ".paradev-cli.update-lock"))).toBe(false);
});
test("the CLI may borrow its parent host's lock without releasing it", () => {
	const path = root();
	const parentPid = 123;
	writeFileSync(join(path, ".paradev-cli.update-lock"), String(parentPid));
	const release = acquireInstallUpdateLock(path, { parentPid });
	release();
	expect(readFileSync(join(path, ".paradev-cli.update-lock"), "utf8")).toBe(
		String(parentPid),
	);
	expect(() => acquireInstallUpdateLock(path)).toThrow("Install update locked");
});
test.each([
	"",
	"0",
])("a missing parent PID cannot borrow a lock containing %j", (contents) => {
	const path = root();
	writeFileSync(join(path, ".paradev-cli.update-lock"), contents);
	expect(() => acquireInstallUpdateLock(path, { parentPid: 0 })).toThrow(
		"Install update locked",
	);
	expect(existsSync(join(path, ".paradev-cli.update-lock"))).toBe(true);
});

test("explains an unwritable install directory without creating a fallback lock", () => {
	if (process.getuid?.() === 0) return;
	const path = root();
	chmodSync(path, 0o500);
	try {
		expect(() => acquireInstallUpdateLock(path)).toThrow(
			"needs write and search access",
		);
		expect(existsSync(join(path, ".paradev-cli.update-lock"))).toBe(false);
	} finally {
		chmodSync(path, 0o700);
	}
	acquireInstallUpdateLock(path)();
});
