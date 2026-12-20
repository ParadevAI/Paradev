import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveLinuxInstall } from "./linux-install";

let appDir: string;
let resourcesPath: string;
let aptSourcesPath: string;

beforeEach(() => {
	appDir = mkdtempSync(join(tmpdir(), "paradev-linux-"));
	resourcesPath = join(appDir, "resources");
	aptSourcesPath = join(appDir, "sources.list.d");
	mkdirSync(resourcesPath);
	mkdirSync(aptSourcesPath);
});

afterEach(() => rmSync(appDir, { recursive: true, force: true }));

function install(type: string) {
	writeFileSync(join(resourcesPath, "package-type"), `${type}\n`);
	return { resourcesPath, aptSourcesPath, isCanary: false };
}

test("RPM, Arch and Nix use the matching launcher and system updates", () => {
	for (const type of ["rpm", "pacman", "nix"]) {
		const paths = install(type);
		expect(resolveLinuxInstall(paths)).toEqual({
			updateSource: "system",
			desktopName: "com.superset.desktop.desktop",
		});
		expect(resolveLinuxInstall({ ...paths, isCanary: true })).toEqual({
			updateSource: "system",
			desktopName: "com.superset.desktop.canary.desktop",
		});
	}
});

test("standalone deb keeps in-app updates until the matching APT source exists", () => {
	const stable = install("deb");
	const canary = { ...stable, isCanary: true };
	expect(resolveLinuxInstall(stable).updateSource).toBe("deb");
	writeFileSync(join(aptSourcesPath, "paradev.sources"), "");
	expect(resolveLinuxInstall(stable).updateSource).toBe("system");
	expect(resolveLinuxInstall(canary).updateSource).toBe("deb");
	writeFileSync(join(aptSourcesPath, "paradev-canary.list"), "");
	expect(resolveLinuxInstall(canary).updateSource).toBe("system");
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
	).toBe("system");
});

test("unknown or missing package types do not self-update", () => {
	expect(
		resolveLinuxInstall({ resourcesPath, isCanary: false }).updateSource,
	).toBe("system");
	expect(resolveLinuxInstall(install("other")).updateSource).toBe("system");
});
