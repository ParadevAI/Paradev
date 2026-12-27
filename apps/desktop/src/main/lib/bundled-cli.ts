import {
	closeSync,
	existsSync,
	lstatSync,
	openSync,
	readSync,
	statSync,
	unlinkSync,
} from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { msg } from "@lingui/core/macro";
import { getBinDir } from "@superset/agent-setup/paths";
import { i18n } from "@superset/i18n";
import { app } from "electron";
import { persistAppImageTool } from "./appimage-cli";

export const BUNDLED_CLI_SHIM_MARKER = "# Superset bundled CLI shim v1";
const SHIM_HEADER_BYTES = 2048;
/** `paradev` is the name we show and `superset` its alias; both shims exec the same binary. */
const BUNDLED_CLI_COMMANDS = ["superset", "paradev"] as const;

type BundledCliInstallStatus = "installed" | "missing" | "skipped";

interface InstallShimOptions {
	binDir?: string;
	platform?: NodeJS.Platform;
	isAppImage?: boolean;
}

interface InstallBundledCliShimOptions extends InstallShimOptions {
	bundledCliPath?: string | null;
}

interface InstallBundledPdevShimOptions extends InstallShimOptions {
	bundledPdevPath?: string | null;
}

function isAppImage(options: InstallShimOptions): boolean {
	return (
		(options.platform ?? process.platform) === "linux" &&
		(options.isAppImage ?? (app.isPackaged && !!process.env.APPIMAGE))
	);
}

type ShimEnv = Array<[string, string]>;

export function getBundledCliBinaryName(
	platform: NodeJS.Platform = process.platform,
): string {
	return platform === "win32" ? "superset.exe" : "superset";
}

export function getBundledCliShimName(
	platform: NodeJS.Platform = process.platform,
): string {
	return shimName("superset", platform);
}

function shimName(command: string, platform: NodeJS.Platform): string {
	return platform === "win32" ? `${command}.cmd` : command;
}

function quoteShellLiteral(value: string): string {
	return `'${value.replaceAll("'", `'"'"'`)}'`;
}

function quoteCmdLiteral(value: string): string {
	return `"${value.replaceAll('"', '""')}"`;
}

/**
 * A dev build talks to a dev stack, and the binary defaults to production, so
 * the addresses travel in the shim rather than being compiled into the CLI.
 */
function devStackAddresses(): ShimEnv {
	if (app.isPackaged) return [];
	const api = process.env.NEXT_PUBLIC_API_URL;
	const web = process.env.NEXT_PUBLIC_WEB_URL;
	const realtime = process.env.REALTIME_URL;
	return [
		...(api ? ([["SUPERSET_API_URL", api]] as Array<[string, string]>) : []),
		...(web ? ([["SUPERSET_WEB_URL", web]] as Array<[string, string]>) : []),
		...(realtime
			? ([["REALTIME_URL", realtime]] as Array<[string, string]>)
			: []),
	];
}

export function buildBundledCliShim(
	bundledCliPath: string,
	platform: NodeJS.Platform = process.platform,
): string {
	return buildShim(bundledCliPath, platform, devStackAddresses());
}

export function buildBundledPdevShim(
	bundledPdevPath: string,
	platform: NodeJS.Platform = process.platform,
): string {
	return buildShim(bundledPdevPath, platform, []);
}

function buildAppImageShim(executable: string, runtime?: string) {
	const unavailable = i18n._(
		msg({
			message: "This command is unavailable. Restart Paradev to restore it.",
		}),
	);
	const missingRuntime = runtime
		? ` || [ ! -d ${quoteShellLiteral(runtime)} ]`
		: "";
	// EX_UNAVAILABLE lets scheduled jobs distinguish a missing install from a CLI error.
	return `#!/bin/sh
${BUNDLED_CLI_SHIM_MARKER}
binary=${quoteShellLiteral(executable)}
if [ ! -f "$binary" ] || [ ! -x "$binary" ]${missingRuntime}; then
  printf '%s — %s\\n' "\${0##*/}" ${quoteShellLiteral(unavailable)} >&2
  exit 69
fi
exec "$binary" "$@"
`;
}

function buildShim(
	binaryPath: string,
	platform: NodeJS.Platform,
	env: ShimEnv,
): string {
	if (platform === "win32") {
		const sets = env.map(([key, value]) => `set ${key}=${value}\r\n`).join("");
		return `@echo off\r\nrem ${BUNDLED_CLI_SHIM_MARKER}\r\n${sets}${quoteCmdLiteral(
			binaryPath,
		)} %*\r\n`;
	}

	const exports = env
		.map(([key, value]) => `export ${key}=${quoteShellLiteral(value)}\n`)
		.join("");
	return `#!/bin/sh
${BUNDLED_CLI_SHIM_MARKER}
${exports}exec ${quoteShellLiteral(binaryPath)} "$@"
`;
}

function getBundledCliCandidates(platform: NodeJS.Platform): string[] {
	const binaryName = getBundledCliBinaryName(platform);
	const candidates = [
		app.isPackaged
			? path.join(process.resourcesPath, "resources/bin", binaryName)
			: null,
		path.join(__dirname, "../resources/bin", binaryName),
		path.join(app.getAppPath(), "dist/resources/bin", binaryName),
		path.resolve(app.getAppPath(), "../../packages/cli/dist", binaryName),
	];

	return candidates.filter((candidate): candidate is string => !!candidate);
}

export function resolveBundledCliPath(
	platform: NodeJS.Platform = process.platform,
): string | null {
	return (
		getBundledCliCandidates(platform).find((candidate) =>
			existsSync(candidate),
		) ?? null
	);
}

function getBundledPdevCandidates(): string[] {
	const relative = path.join("pdev", "pdev");
	const candidates = [
		app.isPackaged
			? path.join(process.resourcesPath, "resources/bin", relative)
			: null,
		path.join(__dirname, "../resources/bin", relative),
		path.join(app.getAppPath(), "dist/resources/bin", relative),
	];

	return candidates.filter((candidate): candidate is string => !!candidate);
}

function hasBundledPdev(candidate: string): boolean {
	// A disconnected mount must raise an error here or we would remove a working shim.
	return statSync(candidate, { throwIfNoEntry: false }) !== undefined;
}

export function resolveBundledPdevPath(
	platform: NodeJS.Platform = process.platform,
): string | null {
	if (platform === "win32") return null;
	return getBundledPdevCandidates().find(hasBundledPdev) ?? null;
}

function shouldReplaceShim(shimPath: string): boolean {
	const stat = lstatSync(shimPath, { throwIfNoEntry: false });
	if (!stat) return true;
	if (!stat.isFile()) return false;

	const fd = openSync(shimPath, "r");
	try {
		const buffer = Buffer.alloc(Math.min(SHIM_HEADER_BYTES, stat.size));
		const bytesRead = readSync(fd, buffer, 0, buffer.length, 0);
		return buffer
			.toString("utf-8", 0, bytesRead)
			.includes(BUNDLED_CLI_SHIM_MARKER);
	} finally {
		closeSync(fd);
	}
}

export async function installBundledCliShim(
	options: InstallBundledCliShimOptions = {},
): Promise<BundledCliInstallStatus> {
	const platform = options.platform ?? process.platform;
	const bundledCliPath =
		options.bundledCliPath ?? resolveBundledCliPath(platform);
	if (!bundledCliPath || !existsSync(bundledCliPath)) {
		console.debug("[bundled-cli] No bundled CLI binary found");
		return "missing";
	}
	const binDir = options.binDir ?? getBinDir();
	const shims = BUNDLED_CLI_COMMANDS.map((command) =>
		path.join(binDir, shimName(command, platform)),
	);
	if (!shims.some(shouldReplaceShim)) return "skipped";
	const contents = isAppImage(options)
		? buildAppImageShim(
				await persistAppImageTool(binDir, "superset", bundledCliPath),
			)
		: buildBundledCliShim(bundledCliPath, platform);
	const [status] = await Promise.all(
		shims.map((shimPath) => installShim({ shimPath, contents, platform })),
	);
	return status ?? "missing";
}

export async function installBundledPdevShim(
	options: InstallBundledPdevShimOptions = {},
): Promise<BundledCliInstallStatus> {
	const platform = options.platform ?? process.platform;
	const binDir = options.binDir ?? getBinDir();
	const shimPath = path.join(binDir, shimName("pdev", platform));
	const bundledPdevPath =
		options.bundledPdevPath ?? resolveBundledPdevPath(platform);
	if (!bundledPdevPath || !hasBundledPdev(bundledPdevPath)) {
		console.debug("[bundled-cli] No bundled pdev binary found");
		if (existsSync(shimPath) && shouldReplaceShim(shimPath)) {
			unlinkSync(shimPath);
		}
		return "missing";
	}
	if (!shouldReplaceShim(shimPath)) return "skipped";
	if (isAppImage(options)) {
		const executable = await persistAppImageTool(
			binDir,
			"pdev",
			bundledPdevPath,
		);
		const runtime = existsSync(
			path.join(path.dirname(bundledPdevPath), "pdev-runtime"),
		)
			? path.join(path.dirname(executable), "pdev-runtime")
			: undefined;
		return installShim({
			shimPath,
			contents: buildAppImageShim(executable, runtime),
			platform,
		});
	}
	return installShim({
		shimPath,
		contents: buildBundledPdevShim(bundledPdevPath, platform),
		platform,
	});
}

async function installShim(options: {
	shimPath: string;
	contents: string;
	platform: NodeJS.Platform;
}): Promise<BundledCliInstallStatus> {
	const { shimPath, contents, platform } = options;
	const binDir = path.dirname(shimPath);
	await mkdir(binDir, { recursive: true });
	const staging = await mkdtemp(path.join(binDir, ".shim-"));
	try {
		const staged = path.join(staging, path.basename(shimPath));
		await writeFile(staged, contents, {
			mode: platform === "win32" ? 0o644 : 0o755,
		});
		if (!shouldReplaceShim(shimPath)) {
			console.warn(
				`[bundled-cli] Skipping ${shimPath}; an unmanaged file already exists`,
			);
			return "skipped";
		}
		await rename(staged, shimPath);
	} finally {
		await rm(staging, { recursive: true, force: true });
	}

	console.log(`[bundled-cli] Installed shim at ${shimPath}`);
	return "installed";
}
