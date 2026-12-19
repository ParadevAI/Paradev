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

function isMissing(error: unknown): boolean {
	const code = (error as NodeJS.ErrnoException | null)?.code;
	return code === "ENOENT" || code === "ENOTDIR";
}

/** Fails closed: an entry that cannot be read counts as a bundle marker. */
async function hasMarker(
	markerPath: string,
	accept: (stats: Awaited<ReturnType<typeof fs.stat>>) => boolean,
): Promise<boolean> {
	try {
		return accept(await fs.stat(markerPath));
	} catch (error) {
		return !isMissing(error);
	}
}

async function isBundleDirectory(names: string[], realPath: string) {
	if (names.some((name) => BUNDLE_DIRECTORY_EXTENSIONS.has(extensionOf(name))))
		return true;
	return (
		(await hasMarker(
			nodePath.join(realPath, "Contents", "Info.plist"),
			() => true,
		)) ||
		(await hasMarker(nodePath.join(realPath, "Contents", "MacOS"), (stats) =>
			stats.isDirectory(),
		))
	);
}

/**
 * Whether the OS default handler would run `filePath` instead of showing it:
 * an app or other package directory, a script or shortcut file, or a file with
 * an execute bit. A missing path returns false; a path that cannot be read
 * returns true, so the caller reveals it instead of opening it.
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
	} catch (error) {
		return !isMissing(error);
	}
	const names = [filePath, realPath];
	if (stats.isDirectory()) return isBundleDirectory(names, realPath);
	if (names.some((name) => LAUNCHABLE_FILE_EXTENSIONS.has(extensionOf(name))))
		return true;
	return platform !== "win32" && (stats.mode & 0o111) !== 0;
}
