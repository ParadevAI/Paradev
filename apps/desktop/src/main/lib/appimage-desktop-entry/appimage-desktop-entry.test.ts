import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
	buildAppImageDesktopEntry,
	ensureAppImageDesktopEntry,
	publishIfUnchanged,
	quoteExecArg,
} from "./appimage-desktop-entry";

const SOURCE = `[Desktop Entry]
Name=Paradev
Exec=AppRun --no-sandbox %U
Terminal=false
Type=Application
Icon=superset
StartupWMClass=superset
X-AppImage-Version=2.0.20
Actions=new-window;
MimeType=x-scheme-handler/superset;x-scheme-handler/paradev;
Categories=Utility;

[Desktop Action new-window]
Name=New Window
Exec=superset --new-window
`;

describe("quoteExecArg", () => {
	it("escapes reserved characters, percent signs and backslashes", () => {
		expect(quoteExecArg('/a b/x"$`\\%.AppImage')).toBe(
			'"/a b/x\\\\"\\\\$\\\\`\\\\\\\\%%.AppImage"',
		);
	});
});

describe("buildAppImageDesktopEntry", () => {
	it("keeps percent escapes out of the executable GLib looks up", () => {
		const entry = buildAppImageDesktopEntry({
			source: SOURCE,
			appImagePath: "/Apps/100% Paradev.AppImage",
			iconPath: "/icons/paradev.png",
			identity: "stable",
		});
		expect(entry).toContain(
			'Exec=/usr/bin/env "/Apps/100%% Paradev.AppImage" --no-sandbox %U',
		);
		expect(entry).toContain(
			'Exec=/usr/bin/env "/Apps/100%% Paradev.AppImage" --no-sandbox --new-window',
		);
		expect(entry).toContain("TryExec=/Apps/100% Paradev.AppImage");
	});

	it("points Exec, actions and Icon at the image and keeps the rest", () => {
		const entry = buildAppImageDesktopEntry({
			source: SOURCE,
			appImagePath: "/home/u/Apps/paradev 2.AppImage",
			iconPath: "/home/u/.local/share/icons/paradev-appimage.png",
			identity: "stable",
		});
		expect(entry).toBe(`[Desktop Entry]
Name=Paradev
Exec="/home/u/Apps/paradev 2.AppImage" --no-sandbox %U
Terminal=false
Type=Application
Icon=/home/u/.local/share/icons/paradev-appimage.png
StartupWMClass=superset
X-AppImage-Version=2.0.20
Actions=new-window;
MimeType=x-scheme-handler/superset;x-scheme-handler/paradev;
Categories=Utility;
TryExec=/home/u/Apps/paradev 2.AppImage
X-Paradev-AppImage-Integration=stable

[Desktop Action new-window]
Name=New Window
Exec="/home/u/Apps/paradev 2.AppImage" --no-sandbox --new-window
`);
	});
});

describe("ensureAppImageDesktopEntry", () => {
	let root: string;
	let dataHome: string;
	let appDir: string;
	const appsDir = () => path.join(dataHome, "applications");
	const run = (appImage: string, version = "2.0.20") =>
		ensureAppImageDesktopEntry({
			env: {
				APPIMAGE: appImage,
				APPDIR: appDir,
				XDG_DATA_HOME: dataHome,
				HOME: root,
			},
			version,
			onChanged: () => {},
		});

	beforeEach(() => {
		root = mkdtempSync(path.join(tmpdir(), "appimage-entry-"));
		dataHome = path.join(root, "data");
		appDir = path.join(root, "appdir");
		mkdirSync(appDir);
		writeFileSync(path.join(appDir, "superset.desktop"), SOURCE);
		writeFileSync(path.join(appDir, ".DirIcon"), "png");
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	it("writes once, is idempotent, and follows a moved image", async () => {
		expect(await run("/opt/a/paradev.AppImage")).toBe("written");
		expect(await run("/opt/a/paradev.AppImage")).toBe("unchanged");
		expect(await run("/opt/b/paradev.AppImage")).toBe("written");
		const entry = readFileSync(
			path.join(appsDir(), "paradev-appimage.desktop"),
			"utf8",
		);
		expect(entry).toContain('Exec="/opt/b/paradev.AppImage" --no-sandbox %U');
		expect(
			readFileSync(
				path.join(dataHome, "icons", "paradev-appimage.png"),
				"utf8",
			),
		).toBe("png");
	});

	it("keeps canary in its own entry", async () => {
		await run("/opt/stable.AppImage");
		await run("/opt/canary.AppImage", "2.0.21-canary.1");
		const canary = readFileSync(
			path.join(appsDir(), "paradev-canary-appimage.desktop"),
			"utf8",
		);
		expect(canary).toContain("X-Paradev-AppImage-Integration=canary");
		const stable = readFileSync(
			path.join(appsDir(), "paradev-appimage.desktop"),
			"utf8",
		);
		expect(stable).toContain('Exec="/opt/stable.AppImage"');
	});

	it("leaves an entry without our marker alone", async () => {
		mkdirSync(appsDir(), { recursive: true });
		const file = path.join(appsDir(), "paradev-appimage.desktop");
		writeFileSync(file, "[Desktop Entry]\nName=Mine\n");
		expect(await run("/opt/paradev.AppImage")).toBe("skipped");
		expect(readFileSync(file, "utf8")).toBe("[Desktop Entry]\nName=Mine\n");
	});

	it("skips an image another integrator already lists", async () => {
		mkdirSync(appsDir(), { recursive: true });
		writeFileSync(
			path.join(appsDir(), "appimagekit_abc-superset.desktop"),
			"[Desktop Entry]\nExec=/opt/paradev.AppImage %U\n",
		);
		expect(await run("/opt/paradev.AppImage")).toBe("skipped");
	});

	it("preserves a manually renamed launcher even when the image moves", async () => {
		await run("/opt/Paradev.AppImage");
		const file = path.join(appsDir(), "paradev-appimage.desktop");
		const custom = readFileSync(file, "utf8").replace(
			"Name=Paradev",
			"Name=Custom",
		);
		writeFileSync(file, custom);
		expect(await run("/new/Paradev.AppImage")).toBe("skipped");
		expect(readFileSync(file, "utf8")).toBe(custom);
	});

	it("leaves a custom launcher icon untouched", async () => {
		await run("/opt/Paradev.AppImage");
		const file = path.join(dataHome, "icons", "paradev-appimage.png");
		writeFileSync(file, "custom");
		expect(await run("/opt/Paradev.AppImage")).toBe("skipped");
		expect(readFileSync(file, "utf8")).toBe("custom");
	});

	it("respects the per-user desktop integration opt-out", async () => {
		const dir = path.join(dataHome, "appimagekit");
		mkdirSync(dir, { recursive: true });
		writeFileSync(path.join(dir, "no_desktopintegration"), "");
		expect(await run("/opt/paradev.AppImage")).toBe("skipped");
	});

	it("defers to a launcher manager that moved the AppImage", async () => {
		await run("/opt/old.AppImage");
		writeFileSync(
			path.join(appsDir(), "manual.desktop"),
			'[Desktop Entry]\nExec="/opt/New Name.AppImage" %U\n',
		);
		expect(await run("/opt/New Name.AppImage")).toBe("skipped");
		expect(
			readFileSync(path.join(appsDir(), "paradev-appimage.desktop"), "utf8"),
		).toContain("TryExec=/opt/old.AppImage");
	});

	it("distinguishes an AppImage from a backup with a longer name", async () => {
		mkdirSync(appsDir(), { recursive: true });
		writeFileSync(
			path.join(appsDir(), "backup.desktop"),
			"[Desktop Entry]\nExec=/opt/paradev.AppImage.old %U\n",
		);
		expect(await run("/opt/paradev.AppImage")).toBe("written");
	});

	it("finishes an update interrupted between the icon and entry writes", async () => {
		await run("/opt/old.AppImage");
		writeFileSync(path.join(appDir, ".DirIcon"), "updated");
		writeFileSync(
			path.join(dataHome, "icons", "paradev-appimage.png"),
			"updated",
		);
		expect(await run("/opt/new.AppImage")).toBe("written");
		expect(await run("/opt/new.AppImage")).toBe("unchanged");
	});

	it("recognizes another manager's symlink without writing through our own", async () => {
		mkdirSync(appsDir(), { recursive: true });
		const target = path.join(root, "other.desktop");
		writeFileSync(target, "[Desktop Entry]\nExec=/opt/paradev.AppImage %U\n");
		symlinkSync(target, path.join(appsDir(), "managed.desktop"));
		expect(await run("/opt/paradev.AppImage")).toBe("skipped");
		symlinkSync(target, path.join(appsDir(), "paradev-appimage.desktop"));
		expect(await run("/opt/new.AppImage")).toBe("skipped");
		expect(readFileSync(target, "utf8")).toContain(
			"Exec=/opt/paradev.AppImage",
		);
	});

	it("preserves a save between inspection and publication and clears staging", async () => {
		const file = path.join(root, "launcher.desktop");
		writeFileSync(file, "user edit");
		expect(
			await publishIfUnchanged(file, "update", Buffer.from("original")),
		).toBe(false);
		expect(readFileSync(file, "utf8")).toBe("user edit");
		await expect(
			publishIfUnchanged(file, "update", null),
		).rejects.toMatchObject({ code: "EEXIST" });
		expect(readFileSync(file, "utf8")).toBe("user edit");
		expect(readdirSync(root)).toHaveLength(2);
	});

	it("recognizes an interrupted icon change even after a second upgrade", async () => {
		await run("/opt/old.AppImage");
		const file = path.join(appsDir(), "paradev-appimage.desktop");
		const intermediate = createHash("sha256").update("second").digest("hex");
		writeFileSync(
			file,
			readFileSync(file, "utf8").replace("\n", ` ${intermediate}\n`),
		);
		const icon = path.join(dataHome, "icons", "paradev-appimage.png");
		writeFileSync(icon, "second");
		writeFileSync(path.join(appDir, ".DirIcon"), "third");
		expect(await run("/opt/third.AppImage")).toBe("written");
		expect(readFileSync(icon, "utf8")).toBe("third");
		expect(await run("/opt/third.AppImage")).toBe("unchanged");
	});

	it("skips outside an AppImage", async () => {
		expect(
			await ensureAppImageDesktopEntry({
				env: { XDG_DATA_HOME: dataHome },
				version: "2.0.20",
				onChanged: () => {},
			}),
		).toBe("skipped");
	});
});
