import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isLaunchablePath } from "./isLaunchablePath";

describe("isLaunchablePath", () => {
	let dir: string;

	beforeEach(async () => {
		dir = await fs.mkdtemp(path.join(os.tmpdir(), "launchable-"));
	});

	afterEach(async () => {
		await fs.rm(dir, { recursive: true, force: true });
	});

	async function file(name: string, mode = 0o644): Promise<string> {
		const target = path.join(dir, name);
		await fs.mkdir(path.dirname(target), { recursive: true });
		await fs.writeFile(target, "x");
		await fs.chmod(target, mode);
		return target;
	}

	test("a plain folder and a plain file are not launchable", async () => {
		await fs.mkdir(path.join(dir, "src"));
		expect(await isLaunchablePath(path.join(dir, "src"), "darwin")).toBe(false);
		expect(await isLaunchablePath(await file("README.md"), "darwin")).toBe(
			false,
		);
	});

	test.each([
		"Evil.app",
		"Setup.pkg",
		"Thing.bundle",
		"Kit.framework",
		"PANE.PrefPane",
	])("the %s directory is a bundle", async (name) => {
		await fs.mkdir(path.join(dir, name));
		expect(await isLaunchablePath(path.join(dir, name), "darwin")).toBe(true);
	});

	test("a directory with Contents/Info.plist is a package", async () => {
		await file("Disguised/Contents/Info.plist");
		expect(await isLaunchablePath(path.join(dir, "Disguised"), "darwin")).toBe(
			true,
		);
	});

	test.each([
		"run.command",
		"x.terminal",
		"link.webloc",
		"link.fileloc",
		"t.tool",
		"Setup.EXE",
	])("the %s file is launchable", async (name) => {
		expect(await isLaunchablePath(await file(name), "darwin")).toBe(true);
	});

	test("a file with an execute bit is launchable except on Windows", async () => {
		const script = await file("build", 0o755);
		expect(await isLaunchablePath(script, "darwin")).toBe(true);
		expect(await isLaunchablePath(script, "win32")).toBe(false);
	});

	test("a symlink is judged by its target", async () => {
		await fs.mkdir(path.join(dir, "Real.app"));
		const link = path.join(dir, "harmless");
		await fs.symlink(path.join(dir, "Real.app"), link);
		expect(await isLaunchablePath(link, "darwin")).toBe(true);
	});

	test("a missing path is not launchable", async () => {
		expect(await isLaunchablePath(path.join(dir, "gone.app"), "darwin")).toBe(
			false,
		);
	});
});
