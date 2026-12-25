import { afterEach, expect, test } from "bun:test";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readlinkSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	installBundle,
	replaceBundle,
	writeBundleInventory,
} from "./install-bundle";

const scratch: string[] = [];
function fixture() {
	const dir = mkdtempSync(join(tmpdir(), "install-bundle-"));
	scratch.push(dir);
	const root = join(dir, "superset");
	const staged = join(dir, "new");
	for (const bundle of [root, staged]) {
		for (const name of ["bin", "lib", "share"])
			mkdirSync(join(bundle, name), { recursive: true });
		for (const path of ["bin/superset", "bin/superset-host", "lib/node"]) {
			writeFileSync(join(bundle, path), bundle === root ? "old" : "new");
		}
		symlinkSync("superset", join(bundle, "bin/paradev"));
		writeFileSync(
			join(bundle, bundle === root ? "lib/obsolete" : "lib/added"),
			"runtime",
		);
		writeBundleInventory(bundle);
	}
	return { root, staged };
}
afterEach(() => {
	for (const dir of scratch.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

test("updates only shipped files and leaves projects and previous backups in place", () => {
	const { root, staged } = fixture();
	const extra = [
		join(root, "projects"),
		join(root, "lib", "personal"),
		join(root, ".git"),
		`${root}.bak`,
	];
	for (const dir of extra) {
		mkdirSync(dir);
		writeFileSync(join(dir, "work"), "uncommitted");
	}
	const backup = replaceBundle(root, staged);
	expect(readFileSync(join(root, "bin/superset"), "utf8")).toBe("new");
	expect(readlinkSync(join(root, "bin/paradev"))).toBe("superset");
	expect(existsSync(join(root, "lib/obsolete"))).toBe(false);
	expect(existsSync(join(root, "lib/added"))).toBe(true);
	rmSync(backup, { recursive: true });
	for (const dir of extra)
		expect(readFileSync(join(dir, "work"), "utf8")).toBe("uncommitted");
});

test("rolls back the bundle without losing files added during restart", () => {
	const { root, staged } = fixture();
	const backup = replaceBundle(root, staged);
	writeFileSync(join(root, "bin/personal"), "keep");
	replaceBundle(root, backup);
	expect(readlinkSync(join(root, "bin/paradev"))).toBe("superset");
	expect(readFileSync(join(root, "bin/superset"), "utf8")).toBe("old");
	expect(readFileSync(join(root, "bin/personal"), "utf8")).toBe("keep");
	expect(existsSync(join(root, "lib/obsolete"))).toBe(true);
	expect(existsSync(join(root, "lib/added"))).toBe(false);
});

test.each([
	"lib/added",
	"lib/node",
])("refuses to overwrite a local file at %s before changing the install", (path) => {
	const { root, staged } = fixture();
	writeFileSync(join(root, path), "local");
	expect(() => replaceBundle(root, staged)).toThrow(/Refusing/);
	expect(readFileSync(join(root, path), "utf8")).toBe("local");
	expect(readFileSync(join(root, "bin/superset"), "utf8")).toBe("old");
});

test("does not follow a symlink to a user directory for new files", () => {
	const { root, staged } = fixture();
	symlinkSync(root, join(root, "share/projects"));
	mkdirSync(join(staged, "share/projects"));
	writeFileSync(join(staged, "share/projects/private"), "new");
	writeBundleInventory(staged);
	expect(() => replaceBundle(root, staged)).toThrow(/directory/);
	expect(existsSync(join(root, "private"))).toBe(false);
});

test("migration verifies the legacy release without adopting local files", () => {
	const { root, staged } = fixture();
	const legacy = join(root, "..", "legacy");
	rmSync(join(root, "paradev-install.json"));
	cpSync(root, legacy, { recursive: true, verbatimSymlinks: true });
	writeFileSync(join(root, "lib/personal"), "local");
	installBundle(root, staged, legacy);
	expect(readFileSync(join(root, "bin/superset"), "utf8")).toBe("new");
	expect(readFileSync(join(root, "lib/personal"), "utf8")).toBe("local");
	expect(
		readFileSync(join(root, "paradev-install.json"), "utf8"),
	).not.toContain("personal");
});

test("the installer preserves an existing file at the inventory path", () => {
	const { root, staged } = fixture();
	const path = join(root, "paradev-install.json");
	writeFileSync(path, "private");
	expect(() => installBundle(root, staged)).toThrow();
	expect(readFileSync(path, "utf8")).toBe("private");
	expect(readFileSync(join(root, "bin/superset"), "utf8")).toBe("old");
});

test("missing staging files leave the installed bundle and backups alone", () => {
	const { root, staged } = fixture();
	rmSync(join(staged, "lib/node"));
	expect(() => replaceBundle(root, staged)).toThrow();
	expect(readFileSync(join(root, "bin/superset"), "utf8")).toBe("old");
	expect(existsSync(`${root}.bak`)).toBe(false);
});
