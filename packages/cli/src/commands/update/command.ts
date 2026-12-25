import { spawn } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { boolean, CLIError, string } from "@superset/cli-framework";
import { CANONICAL_URLS } from "@superset/shared/constants";
import {
	currentRelease,
	installBundle,
	installRootFromExecPath,
} from "@superset/shared/install-bundle";
import { acquireInstallUpdateLock } from "@superset/shared/install-update-lock";
import { command } from "../../lib/command";
import { env, isDesktopBundled } from "../../lib/env";

// `cli-latest` is a rolling GH Release/tag updated by build-cli.yml on every
// CLI release. Reading from a fixed download path (rather than the global
// `/releases/latest` endpoint, which doesn't filter by tag prefix) keeps the
// CLI's update channel independent of desktop releases — which would otherwise
// shadow CLI on `/releases/latest`.
const ROLLING_DOWNLOAD_BASE =
	"https://github.com/paradevai/paradev/releases/download/cli-latest";

function detectTarget(): string {
	const arch = process.arch === "arm64" ? "arm64" : "x64";
	if (process.platform === "darwin") return `darwin-${arch}`;
	if (process.platform === "linux") return `linux-${arch}`;
	throw new CLIError(
		`Unsupported platform: ${process.platform}/${process.arch}`,
	);
}

function getCurrentVersion(): string {
	return env.VERSION;
}

async function fetchLatestVersion(): Promise<string> {
	const response = await fetch(`${ROLLING_DOWNLOAD_BASE}/version.txt`, {
		redirect: "follow",
	});
	if (!response.ok) {
		throw new CLIError(
			`Failed to fetch latest CLI version: ${response.status} ${response.statusText}`,
		);
	}
	const version = (await response.text()).trim();
	if (!version) {
		throw new CLIError("Empty version manifest at cli-latest");
	}
	return version;
}

function tarballUrl(target: string, version?: string): string {
	if (!version) {
		return `${ROLLING_DOWNLOAD_BASE}/paradev-${target}.tar.gz`;
	}
	return `https://github.com/paradevai/paradev/releases/download/cli-v${version}/paradev-${target}.tar.gz`;
}

const SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.]+)?$/;

async function downloadAndExtract(url: string, destDir: string): Promise<void> {
	const response = await fetch(url);
	if (!response.ok || !response.body) {
		throw new CLIError(`Download failed: ${response.status}`);
	}

	const tar = spawn("tar", ["-xzf", "-", "-C", destDir], {
		stdio: ["pipe", "ignore", "inherit"],
	});

	const extracted = new Promise<void>((resolve, reject) => {
		tar.once("error", reject);
		tar.once("close", (code) => {
			if (code === 0) resolve();
			else reject(new CLIError(`tar exited with code ${code}`));
		});
	});
	await Promise.all([
		extracted,
		pipeline(
			Readable.fromWeb(
				response.body as unknown as Parameters<typeof Readable.fromWeb>[0],
			),
			tar.stdin,
		),
	]);
}

export default command({
	sandbox: false,
	description: "Update the Paradev CLI and host service to the latest release",
	skipMiddleware: true,
	options: {
		check: boolean().desc("Only check for updates; don't install"),
		force: boolean().desc("Re-install even if already on that version"),
		version: string().desc("Install a specific versioned CLI bundle"),
		keepBackup: boolean().desc(
			"Retired. Versioned installs always retain the previous release",
		),
	},
	run: async ({ options }) => {
		if (isDesktopBundled()) {
			throw new CLIError(
				"This CLI is bundled with the Paradev desktop app and updates together with the app.",
				`For a standalone CLI that updates in place: curl -fsSL ${CANONICAL_URLS.MARKETING}/cli/install.sh | sh`,
			);
		}

		const target = detectTarget();
		const currentVersion = getCurrentVersion();
		if (currentVersion === "0.0.0-dev") {
			throw new CLIError(
				"`paradev update` is only available in built binaries",
				"You're running a dev build (`bun run dev`). Re-run with the released binary.",
			);
		}

		const pinnedVersion = options.version?.replace(/^cli-v/, "");
		if (pinnedVersion && !SEMVER_RE.test(pinnedVersion)) {
			throw new CLIError(
				`Invalid --version: ${options.version}`,
				"Expected a semver like 0.1.2 (or cli-v0.1.2).",
			);
		}

		const targetVersion = pinnedVersion ?? (await fetchLatestVersion());
		const upToDate = !options.force && currentVersion === targetVersion;

		if (options.check) {
			return {
				data: {
					current: currentVersion,
					target: targetVersion,
					upToDate,
					pinned: !!pinnedVersion,
				},
				message: upToDate
					? `Up to date (${currentVersion}).`
					: pinnedVersion
						? `Will install pinned ${targetVersion} (currently ${currentVersion}).`
						: `Update available: ${currentVersion} → ${targetVersion}`,
			};
		}

		// Legacy hosts unconditionally delete <root>.bak or roll back the entire root.
		if (options.keepBackup) {
			throw new CLIError(
				"Restart the host with the installed Paradev CLI before updating.",
			);
		}

		if (upToDate) {
			return {
				data: {
					current: currentVersion,
					target: targetVersion,
					updated: false,
				},
				message: `Already on ${currentVersion}.`,
			};
		}

		const installRoot = installRootFromExecPath(realpathSync(process.execPath));
		if (!installRoot)
			throw new CLIError(
				"Use the standalone installer or the package manager that installed this CLI.",
			);
		const releaseLock = acquireInstallUpdateLock(installRoot, {
			parentPid: process.ppid,
		});
		let tempDir: string | undefined;
		try {
			currentRelease(installRoot);
			tempDir = mkdtempSync(join(installRoot, ".paradev-stage-"));
			await downloadAndExtract(tarballUrl(target, pinnedVersion), tempDir);
			installBundle(installRoot, tempDir, targetVersion);
			tempDir = undefined;

			return {
				data: {
					current: currentVersion,
					target: targetVersion,
					updated: true,
					installRoot,
				},
				message: pinnedVersion
					? `Installed ${targetVersion} (${installRoot})`
					: `Updated ${currentVersion} → ${targetVersion} (${installRoot})`,
			};
		} finally {
			try {
				if (tempDir) rmSync(tempDir, { recursive: true, force: true });
			} finally {
				releaseLock();
			}
		}
	},
});
