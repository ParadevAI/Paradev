import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	canInstallStandaloneDeb,
	isAptManaged,
	resolveLinuxInstall,
} from "./linux-install";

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
		const updateSource = type === "rpm" ? "rpm" : "system";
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

test("a staged deb cannot overwrite a new APT source or a changed installation", async () => {
	const check = (status: string, sources = "") =>
		canInstallStandaloneDeb("1.0.0", async (file) =>
			file.endsWith("apt-cache") ? sources : status,
		);
	const installed = "install ok installed 1.0.0";
	expect(await check(installed)).toBe(true);
	expect(
		await check(
			installed,
			"paradev | 1.0.0 | file:/repo stable/main amd64 Packages",
		),
	).toBe(false);
	expect(await check("install ok installed 1.2.0")).toBe(false);
	expect(await check("hold ok installed 1.0.0")).toBe(false);
	expect(await check("deinstall ok config-files 1.0.0")).toBe(false);
});

test("a failed install-time query leaves ownership unknown and retryable", async () => {
	for (const command of ["apt-cache", "dpkg-query"]) {
		const check = (failed: boolean) =>
			canInstallStandaloneDeb("1.0.0", async (file) => {
				if (failed && file.endsWith(command)) throw new Error("unavailable");
				return file.endsWith("apt-cache") ? "" : "install ok installed 1.0.0";
			});
		expect(await check(true)).toBeUndefined();
		expect(await check(false)).toBe(true);
	}
});

test("Canary checks its own Debian version before installing", async () => {
	const names: string[] = [];
	const allowed = await canInstallStandaloneDeb(
		"1.0.0-canary.123",
		async (file, args) => {
			names.push(args.at(-1) ?? "");
			return file.endsWith("apt-cache")
				? ""
				: "install ok installed 1.0.0~canary.123";
		},
	);
	expect(allowed).toBe(true);
	expect(names).toEqual(["paradev-canary", "paradev-canary"]);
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
