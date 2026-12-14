// Mobile releases (`bun run release mobile`). See apps/mobile/RELEASE.md,
// "Shipping a build".
//
//   release mobile [--platform ios|android] [--ref <commit>] [--yes]
//       Runs the EAS release.yml workflow at one commit of main.
//   release mobile review --whats-new <text> [--build <number>] [--dry-run]
//       Runs the "Submit iOS for App Review" GitHub workflow.

import { join } from "node:path";
import { $ } from "bun";
import { fail, info, repoRoot, success, warn } from "./lib.ts";

const EAS_CLI = "eas-cli@28.2.0";
const MOBILE_DIR = "apps/mobile";
const REVIEW_WORKFLOW = "submit-ios-review.yml";
const PLATFORMS = ["all", "ios", "android"] as const;

type Platform = (typeof PLATFORMS)[number];

export type MobileOptions =
	| { command: "release"; platform: Platform; ref?: string; yes: boolean }
	| {
			command: "review";
			whatsNew?: string;
			build?: string;
			dryRun: boolean;
	  };

const USAGE = `Usage:
  release mobile [--platform ios|android] [--ref <commit>] [--yes]
  release mobile review --whats-new <text> [--build <number>] [--dry-run]`;

export function parseMobileArgs(argv: string[]): MobileOptions {
	const args = [...argv];
	const value = (flag: string) => {
		const next = args.shift();
		if (!next || next.startsWith("--"))
			throw new Error(`${flag} needs a value.`);
		return next;
	};

	if (args[0] === "review") {
		args.shift();
		const options: MobileOptions = { command: "review", dryRun: false };
		while (args.length > 0) {
			const arg = args.shift();
			if (arg === "--whats-new") options.whatsNew = value(arg);
			else if (arg === "--build") options.build = value(arg);
			else if (arg === "--dry-run") options.dryRun = true;
			else throw new Error(`Unknown option: ${arg}\n${USAGE}`);
		}
		return options;
	}

	const options: MobileOptions = {
		command: "release",
		platform: "all",
		yes: false,
	};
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

async function release(
	root: string,
	options: Extract<MobileOptions, { command: "release" }>,
): Promise<void> {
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
		"Started. When the iOS build has processed: bun run release mobile review --whats-new <text>",
	);
}

async function review(
	root: string,
	options: Extract<MobileOptions, { command: "review" }>,
): Promise<void> {
	const whatsNew =
		options.whatsNew ??
		(process.stdin.isTTY ? prompt("What's New in this version:") : null);
	if (!whatsNew) fail("Pass --whats-new <text>.");

	const fields = [
		"-f",
		`whats_new=${whatsNew}`,
		"-f",
		`dry_run=${options.dryRun}`,
		...(options.build ? ["-f", `build=${options.build}`] : []),
	];
	await $`gh workflow run ${REVIEW_WORKFLOW} --ref main ${fields}`.cwd(root);
	success(
		`Started ${options.dryRun ? "a dry run of " : ""}Submit iOS for App Review. It waits for approval on the mobile-release environment: gh run list --workflow=${REVIEW_WORKFLOW}`,
	);
}

export async function runMobile(argv: string[]): Promise<void> {
	let options: MobileOptions;
	try {
		options = parseMobileArgs(argv);
	} catch (error) {
		fail((error as Error).message);
	}
	const root = await repoRoot();
	if (options.command === "review") await review(root, options);
	else await release(root, options);
}
