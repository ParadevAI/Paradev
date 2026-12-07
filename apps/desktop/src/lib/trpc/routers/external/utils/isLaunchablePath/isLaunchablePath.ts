import fs from "node:fs/promises";
import nodePath from "node:path";

const BUNDLE_DIRECTORY_EXTENSIONS = new Set([
	".app",
	".appex",
	".action",
	".bundle",
	".component",
	".framework",
	".kext",
	".mdimporter",
	".mpkg",
	".pkg",
	".plugin",
	".prefpane",
	".qlgenerator",
	".saver",
	".scptd",
	".service",
	".shortcut",
	".systemextension",
	".wdgt",
	".workflow",
	".xpc",
]);

const LAUNCHABLE_FILE_EXTENSIONS = new Set([
	".app",
	".applescript",
	".appimage",
	".bat",
	".cmd",
	".com",
	".command",
	".configprofile",
	".cpl",
	".desktop",
	".dmg",
	".exe",
	".fileloc",
	".hta",
	".inetloc",
	".jar",
	".js",
	".jse",
	".lnk",
	".mobileconfig",
	".mpkg",
	".msi",
	".pif",
	".pkg",
	".ps1",
	".reg",
	".run",
	".scpt",
	".scr",
	".sh",
	".shortcut",
	".terminal",
	".tool",
	".url",
	".vbe",
	".vbs",
	".webloc",
	".workflow",
	".wsf",
	".wsh",
]);

function extensionOf(filePath: string): string {
	return nodePath.extname(filePath).toLowerCase();
}

async function exists(filePath: string): Promise<boolean> {
	try {
		await fs.stat(filePath);
		return true;
	} catch {
		return false;
	}
}

async function isBundleDirectory(names: string[], realPath: string) {
	if (names.some((name) => BUNDLE_DIRECTORY_EXTENSIONS.has(extensionOf(name))))
		return true;
	return (
		(await exists(nodePath.join(realPath, "Contents", "Info.plist"))) ||
		(await exists(nodePath.join(realPath, "Contents", "MacOS")))
	);
}

/**
 * Whether the OS default handler would run `filePath` instead of showing it:
 * an app or other package directory, a script or shortcut file, or a file with
 * an execute bit. A missing path returns false.
 */
export async function isLaunchablePath(
	filePath: string,
	platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
	let realPath: string;
	let stats: Awaited<ReturnType<typeof fs.stat>>;
	try {
		realPath = await fs.realpath(filePath);
		stats = await fs.stat(realPath);
	} catch {
		return false;
	}
	const names = [filePath, realPath];
	if (stats.isDirectory()) return isBundleDirectory(names, realPath);
	if (names.some((name) => LAUNCHABLE_FILE_EXTENSIONS.has(extensionOf(name))))
		return true;
	return platform !== "win32" && (stats.mode & 0o111) !== 0;
}
