import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { boolean, CLIError, string } from "@superset/cli-framework";
import { CANONICAL_URLS } from "@superset/shared/constants";
import { acquireInstallUpdateLock } from "@superset/shared/install-update-lock";
import {
	installRuntime,
	isStandaloneRuntime,
	verifyBundle,
} from "@superset/shared/standalone-runtime";
import { command } from "../../lib/command";
import { env, isDesktopBundled } from "../../lib/env";

const DOWNLOAD_BASE = "https://github.com/paradevai/paradev/releases/download";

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
	const response = await fetch(`${DOWNLOAD_BASE}/cli-v2-latest/version.txt`, {
		redirect: "follow",
	});
	if (!response.ok) {
		throw new CLIError(
			`Failed to fetch latest CLI version: ${response.status} ${response.statusText}`,
		);
	}
	const version = (await response.text()).trim();
	if (!SEMVER_RE.test(version)) {
		throw new CLIError("Invalid version manifest at cli-v2-latest");
	}
	return version;
}

const SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.]+)?$/;

async function downloadAndExtract(url: string, destDir: string): Promise<void> {
	const response = await fetch(url);
	if (!response.ok || !response.body) {
		throw new CLIError(`Download failed: ${response.status}`);
	}

	mkdirSync(destDir, { recursive: true });

	const tar = spawn("tar", ["-xzf", "-", "-C", destDir], {
		stdio: ["pipe", "ignore", "inherit"],
	});

	await pipeline(
		Readable.fromWeb(
			response.body as unknown as Parameters<typeof Readable.fromWeb>[0],
		),
		tar.stdin,
	);

	await new Promise<void>((resolve, reject) => {
		tar.once("error", reject);
		tar.once("close", (code) => {
			if (code === 0) resolve();
			else reject(new CLIError(`tar exited with code ${code}`));
		});
	});
}

export default command({
	sandbox: false,
	description: "Update the Paradev CLI and host service to the latest release",
	skipMiddleware: true,
	options: {
		check: boolean().desc("Only check for updates; don't install"),
		force: boolean().desc("Re-install even if already on that version"),
		version: string().desc(
			"Install a specific CLI version (e.g. 0.1.2) instead of the rolling latest",
		),
		keepBackup: boolean().desc(
			"Keep the previous runtime for rollback and report its path",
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

		const installRoot = dirname(dirname(process.execPath));
		if (!options.check && !isStandaloneRuntime(installRoot))
			throw new CLIError(
				"This CLI is not a managed standalone installation.",
				"Use brew upgrade for Homebrew, or install the standalone CLI at https://docs.paradev.com/cli/getting-started#standalone-install",
			);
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

		// Stage as a sibling of the install root so the final renameSync()
		// is an intra-filesystem move. tmpdir() is frequently a separate
		// mount (tmpfs on Linux) — renaming across it fails with EXDEV.
		const releaseLock = acquireInstallUpdateLock(installRoot, {
			allowParent: true,
		});
		let tempDir: string | undefined;
		try {
			tempDir = mkdtempSync(`${installRoot}.update-`);
			await downloadAndExtract(
				`${DOWNLOAD_BASE}/cli-v${targetVersion}/paradev-${target}.tar.gz`,
				tempDir,
			);
			await verifyBundle(tempDir, targetVersion);
			const backupRoot = installRuntime(
				installRoot,
				tempDir,
				options.keepBackup,
			);
			tempDir = undefined;

			const message = pinnedVersion
				? `Installed ${targetVersion} (${installRoot})`
				: `Updated ${currentVersion} → ${targetVersion} (${installRoot})`;
			return {
				data: {
					current: currentVersion,
					target: targetVersion,
					updated: true,
					installRoot,
					...(backupRoot ? { backupRoot } : {}),
				},
				message: backupRoot
					? `${message}\nBackup path: ${backupRoot}`
					: message,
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
