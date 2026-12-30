// Mobile releases (`bun run release mobile`). See apps/mobile/RELEASE.md,
// "Shipping a build".
//
//   release mobile [--platform ios|android] [--ref <commit>] [--yes]
//       Runs the EAS release.yml workflow at one commit of main.

import { join } from "node:path";
import { $ } from "bun";
import { fail, info, repoRoot, success, warn } from "./lib.ts";

const EAS_CLI = "eas-cli@28.2.0";
const MOBILE_DIR = "apps/mobile";
const PLATFORMS = ["all", "ios", "android"] as const;

type Platform = (typeof PLATFORMS)[number];

export type MobileOptions = { platform: Platform; ref?: string; yes: boolean };

const USAGE = `Usage:
  release mobile [--platform ios|android] [--ref <commit>] [--yes]`;

export function parseMobileArgs(argv: string[]): MobileOptions {
	const args = [...argv];
	const value = (flag: string) => {
		const next = args.shift();
		if (!next || next.startsWith("--"))
			throw new Error(`${flag} needs a value.`);
		return next;
	};

	const options: MobileOptions = { platform: "all", yes: false };
	while (args.length > 0) {
		const arg = args.shift();
		if (arg === "--platform") {
			const platform = value(arg);
			if (!PLATFORMS.includes(platform as Platform)) {
				throw new Error(`--platform is one of ${PLATFORMS.join(", ")}.`);
			}
			options.platform = platform as Platform;
		} else if (arg === "--ref") options.ref = value(arg);
		else if (arg === "--yes") options.yes = true;
		else throw new Error(`Unknown option: ${arg}\n${USAGE}`);
	}
	if (options.platform !== "all" && !options.ref) {
		throw new Error(
			"A one-platform run must build the same commit as the first run. Pass it with --ref (eas workflow:view <run id> shows it as git_commit_hash).",
		);
	}
	return options;
}

export function mobileVersion(appConfig: string): string {
	const version = /\bversion: "(\d+\.\d+\.\d+)"/.exec(appConfig)?.[1];
	if (!version) throw new Error("No version in apps/mobile/app.config.ts.");
	return version;
}

async function release(root: string, options: MobileOptions): Promise<void> {
	await $`git fetch origin main`.cwd(root).quiet();
	const ref = options.ref ?? "origin/main";
	const resolved = await $`git rev-parse --verify --quiet ${`${ref}^{commit}`}`
		.cwd(root)
		.nothrow()
		.quiet();
	if (resolved.exitCode !== 0)
		fail(`${ref} is not a commit in this repository.`);
	const sha = resolved.text().trim();
	const version = mobileVersion(
		await $`git show ${`${sha}:${MOBILE_DIR}/app.config.ts`}`.cwd(root).text(),
	);

	info(
		`Mobile ${version} from ${sha.slice(0, 10)}, platform: ${options.platform}.`,
	);
	if (options.platform !== "ios") {
		warn("Android goes to Google's production review as soon as it builds.");
	}
	if (!options.yes) {
		if (!process.stdin.isTTY) fail("Pass --yes to start without a prompt.");
		if (prompt("Start the release? [y/N]")?.toLowerCase() !== "y") {
			fail("Cancelled.");
		}
	}

	const inputs =
		options.platform === "all"
			? []
			: ["--input", `platform=${options.platform}`];
	await $`npx -y ${EAS_CLI} workflow:run release.yml --ref ${sha} ${inputs} --non-interactive`.cwd(
		join(root, MOBILE_DIR),
	);
	success(
		"Started. When the iOS build has processed, submit it for review in App Store Connect (apps/mobile/RELEASE.md).",
	);
}

export async function runMobile(argv: string[]): Promise<void> {
	let options: MobileOptions;
	try {
		options = parseMobileArgs(argv);
	} catch (error) {
		fail((error as Error).message);
	}
	await release(await repoRoot(), options);
}
