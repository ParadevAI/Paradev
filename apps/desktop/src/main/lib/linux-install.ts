import { execFile } from "node:child_process";
import { accessSync, constants, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { app } from "electron";
import { prerelease } from "semver";

interface LinuxInstallPaths {
	resourcesPath: string;
	appImage?: string;
	appDir?: string;
	isCanary: boolean;
}

interface LinuxInstall {
	updateSource: "appimage" | "deb" | "system" | "repository";
	desktopName?: string;
}

export function resolveLinuxInstall({
	resourcesPath,
	appImage,
	appDir,
	isCanary,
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
				updateSource: type === "nix" ? "system" : "repository",
				desktopName: isCanary
					? "com.superset.desktop.canary.desktop"
					: "com.superset.desktop.desktop",
			};
		}
		return { updateSource: type === "deb" ? "deb" : "system" };
	} catch {
		return { updateSource: "system" };
	}
}

async function aptVersions(name: string): Promise<string> {
	const { stdout } = await promisify(execFile)(
		"/usr/bin/apt-cache",
		["madison", name],
		{
			env: { LC_ALL: "C", PATH: "/usr/bin:/bin" },
			timeout: 3000,
		},
	);
	return stdout;
}

export async function isAptManaged(
	isCanary: boolean,
	query = aptVersions,
): Promise<boolean | undefined> {
	const name = isCanary ? "paradev-canary" : "paradev";
	try {
		const versions = await query(name);
		return versions.split("\n").some((line) => {
			const [pkg, version, source] = line
				.split("|")
				.map((field) => field.trim());
			return pkg === name && !!version && source?.endsWith(" Packages");
		});
	} catch {
		return undefined;
	}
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
