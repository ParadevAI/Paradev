import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { app } from "electron";
import { prerelease } from "semver";

interface LinuxInstallPaths {
	resourcesPath: string;
	appImage?: string;
	appDir?: string;
	isCanary: boolean;
	aptSourcesPath?: string;
}

interface LinuxInstall {
	updateSource: "appimage" | "deb" | "system";
	desktopName?: string;
}

export function resolveLinuxInstall({
	resourcesPath,
	appImage,
	appDir,
	isCanary,
	aptSourcesPath = "/etc/apt/sources.list.d",
}: LinuxInstallPaths): LinuxInstall {
	// A terminal started in another AppImage can inherit its APPIMAGE and APPDIR.
	if (appImage && appDir && dirname(resourcesPath) === appDir) {
		try {
			accessSync(appImage, constants.W_OK);
			accessSync(dirname(appImage), constants.W_OK);
			return { updateSource: "appimage" };
		} catch {
			return { updateSource: "system" };
		}
	}

	try {
		const type = readFileSync(
			join(resourcesPath, "package-type"),
			"utf8",
		).trim();
		if (["rpm", "pacman", "nix"].includes(type)) {
			return {
				updateSource: "system",
				desktopName: isCanary
					? "com.superset.desktop.canary.desktop"
					: "com.superset.desktop.desktop",
			};
		}
		if (type !== "deb") return { updateSource: "system" };
	} catch {
		return { updateSource: "system" };
	}
	const name = isCanary ? "paradev-canary" : "paradev";
	const managed = ["sources", "list"].some((extension) =>
		existsSync(join(aptSourcesPath, `${name}.${extension}`)),
	);
	return { updateSource: managed ? "system" : "deb" };
}

export const linuxInstall =
	process.platform === "linux" && app.isPackaged
		? resolveLinuxInstall({
				resourcesPath: process.resourcesPath,
				appImage: process.env.APPIMAGE,
				appDir: process.env.APPDIR,
				isCanary: prerelease(app.getVersion()) !== null,
			})
		: undefined;
