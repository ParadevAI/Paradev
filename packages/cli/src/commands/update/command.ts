import { boolean, CLIError, string } from "@superset/cli-framework";
import { CANONICAL_URLS } from "@superset/shared/constants";
import { command } from "../../lib/command";
import { env, isDesktopBundled } from "../../lib/env";

const SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.]+)?$/;
const DOWNLOAD_BASE = "https://github.com/paradevai/paradev/releases/download";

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

export default command({
	sandbox: false,
	description: "Check the standalone CLI version with --check",
	skipMiddleware: true,
	options: {
		check: boolean().desc("Only check for updates; don't install"),
		force: boolean().desc("Retired. Use the standalone installer"),
		version: string().desc("Compare against a specific version with --check"),
		keepBackup: boolean().desc("Retired. Use the standalone installer"),
	},
	run: async ({ options }) => {
		if (isDesktopBundled()) {
			throw new CLIError(
				"This CLI is bundled with the Paradev desktop app and updates together with the app.",
				`For a standalone CLI: curl -fsSL ${CANONICAL_URLS.MARKETING}/cli/install.sh | sh`,
			);
		}

		const currentVersion = env.VERSION;
		if (currentVersion === "0.0.0-dev") {
			throw new CLIError(
				"`paradev update` is only available in built binaries",
				"You're running a dev build (`bun run dev`). Re-run with the released binary.",
			);
		}

		if (!options.check || options.force || options.keepBackup) {
			throw new CLIError(
				"Standalone self-update is disabled to protect files in your install directory.",
				`Stop your hosts and reinstall with --migrate-from ${currentVersion}. See https://docs.paradev.com/cli/getting-started#standalone-install`,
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
		const upToDate = currentVersion === targetVersion;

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
					? `Comparing with ${targetVersion} (currently ${currentVersion}).`
					: `Reinstall available: ${currentVersion} → ${targetVersion}`,
		};
	},
});
