/**
 * Electron Builder Configuration - Canary Build
 *
 * Extends the base config with canary-specific overrides for internal testing.
 * Can be installed side-by-side with the stable release.
 *
 * @see https://www.electron.build/configuration/configuration
 */

import { existsSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import type { Configuration } from "electron-builder";
import baseConfig, {
	displayName as baseDisplayName,
	legacyAppName,
	linuxDesktop,
	toInstallerFileName,
} from "./electron-builder";
import pkg from "./package.json";
import {
	builderProductName,
	targetPlatforms,
} from "./scripts/builder-product-name";
import { localizeMacDisplayName } from "./scripts/localize-display-name";
import { normalizeLinuxFileModes } from "./scripts/normalize-linux-file-modes";

const productName = `${pkg.productName} Canary`;
const legacyProductName = `${legacyAppName} Canary`;
const displayName = `${baseDisplayName} Canary`;
const canaryIconPath = join(pkg.resources, "build/icons/icon-canary.icns");
const canaryWinIconPath = join(pkg.resources, "build/icons/icon-canary.ico");
const linuxExecutable = "superset-canary";

const config: Configuration = {
	...baseConfig,
	appId: "com.superset.desktop.canary",
	productName: builderProductName({ productName, legacyProductName }),
	...(targetPlatforms(process.argv, process.platform).has("linux") && {
		extraMetadata: { desktopName: `${linuxExecutable}.desktop` },
	}),
	afterPack: async (context) => {
		await localizeMacDisplayName(displayName, legacyProductName)(context);
		await normalizeLinuxFileModes(context);
		if (context.electronPlatformName === "linux") {
			// Older deb updaters relaunch /opt/Superset Canary/superset after upgrading.
			symlinkSync(linuxExecutable, join(context.appOutDir, "superset"));
		}
	},

	publish: {
		provider: "github",
		owner: "paradevai",
		repo: "paradev",
		releaseType: "prerelease",
	},

	dmg: {
		...baseConfig.dmg,
		title: displayName,
		artifactName: `${toInstallerFileName(displayName)}-\${version}-\${arch}.\${ext}`,
	},

	mac: {
		...baseConfig.mac,
		...(existsSync(canaryIconPath) ? { icon: canaryIconPath } : {}),
		artifactName: `Paradev-Canary-\${version}-\${arch}.\${ext}`,
		extendInfo: {
			...baseConfig.mac?.extendInfo,
			CFBundleName: productName,
			CFBundleExecutable: legacyProductName,
			CFBundleDisplayName: legacyProductName,
		},
	},

	deb: {
		...baseConfig.deb,
		packageName: "paradev-canary",
		desktop: linuxDesktop(
			displayName,
			linuxExecutable,
			"/usr/bin/paradev-canary-desktop",
		),
		fpm: [
			"--provides",
			"superset-canary",
			"--conflicts",
			"superset-canary",
			"--replaces",
			"superset-canary",
		],
	},

	linux: {
		...baseConfig.linux,
		executableName: linuxExecutable,
		// electron-builder expands ICNS into hicolor sizes. A single 1024px PNG skips them.
		...(existsSync(canaryIconPath) ? { icon: canaryIconPath } : {}),
		synopsis: `${pkg.description} (Canary)`,
		desktop: linuxDesktop(displayName, linuxExecutable),
		artifactName: `paradev-canary-\${version}-\${arch}.\${ext}`,
	},

	win: {
		...baseConfig.win,
		...(existsSync(canaryWinIconPath) ? { icon: canaryWinIconPath } : {}),
		artifactName: `Paradev-Canary-\${version}-\${arch}.\${ext}`,
	},
};

export default config;
