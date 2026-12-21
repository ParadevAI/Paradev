import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isAptManaged, resolveLinuxInstall } from "./linux-install";

let appDir: string;
let resourcesPath: string;

beforeEach(() => {
	appDir = mkdtempSync(join(tmpdir(), "paradev-linux-"));
	resourcesPath = join(appDir, "resources");
	mkdirSync(resourcesPath);
});

afterEach(() => rmSync(appDir, { recursive: true, force: true }));

function install(type: string) {
	writeFileSync(join(resourcesPath, "package-type"), `${type}\n`);
	return { resourcesPath, isCanary: false };
}

test("RPM, Arch and Nix use the matching launcher and system updates", () => {
	for (const type of ["rpm", "pacman", "nix"]) {
		const paths = install(type);
		const updateSource = type === "nix" ? "system" : "repository";
		expect(resolveLinuxInstall(paths)).toEqual({
			updateSource,
			desktopName: "com.superset.desktop.desktop",
		});
		expect(resolveLinuxInstall({ ...paths, isCanary: true })).toEqual({
			updateSource,
			desktopName: "com.superset.desktop.canary.desktop",
		});
	}
});

test("only an indexed binary for the installed channel gives APT control", async () => {
	expect(resolveLinuxInstall(install("deb")).updateSource).toBe("deb");
	const index = async () =>
		" paradev | 2.0.1 | https://example.org/apt stable/main amd64 Packages\n";
	expect(await isAptManaged(false, index)).toBe(true);
	expect(await isAptManaged(true, index)).toBe(false);
	expect(
		await isAptManaged(
			true,
			async (name) => `${name} | 1.0 | file:/local canary/main arm64 Packages`,
		),
	).toBe(true);
});

test("missing, disabled and source-only repositories preserve deb self-updates", async () => {
	expect(await isAptManaged(false, async () => "")).toBe(false);
	expect(
		await isAptManaged(
			false,
			async () => "paradev | 1.0 | file:/local stable/main Sources",
		),
	).toBe(false);
});

test("a failed APT query leaves update ownership unknown", async () => {
	expect(
		await isAptManaged(false, async () => {
			throw new Error("apt-cache timed out");
		}),
	).toBeUndefined();
});

test("writable AppImages take precedence over a deb marker in the build tree", () => {
	const paths = {
		...install("deb"),
		appDir,
		appImage: join(appDir, "app.AppImage"),
	};
	writeFileSync(paths.appImage, "");
	expect(resolveLinuxInstall(paths).updateSource).toBe("appimage");
});

test("an unavailable image cannot trigger a replacement download", () => {
	const paths = {
		...install("deb"),
		appDir,
		appImage: join(appDir, "gone.AppImage"),
	};
	expect(resolveLinuxInstall(paths).updateSource).toBe("system");
});

test("inherited AppImage variables cannot target a different application", () => {
	const appImage = join(appDir, "other.AppImage");
	writeFileSync(appImage, "");
	expect(
		resolveLinuxInstall({
			...install("pacman"),
			appDir: join(appDir, "other"),
			appImage,
		}).updateSource,
	).toBe("repository");
});

test("unknown or missing package types do not self-update", () => {
	expect(
		resolveLinuxInstall({ resourcesPath, isCanary: false }).updateSource,
	).toBe("system");
	expect(resolveLinuxInstall(install("other")).updateSource).toBe("system");
});
