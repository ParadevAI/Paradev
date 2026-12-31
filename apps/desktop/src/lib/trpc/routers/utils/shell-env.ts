import {
	type ExecFileOptionsWithStringEncoding,
	execFile,
} from "node:child_process";
import { promisify } from "node:util";
import { withAppToolsOnPath } from "@superset/agent-setup/paths";
import { shellEnv } from "shell-env";

const execFileAsync = promisify(execFile);

// Cache the shell environment to avoid repeated shell spawns
let cachedEnv: Record<string, string> | null = null;
let cacheTime = 0;
let isFallbackCache = false;
const CACHE_TTL_MS = 60_000; // 1 minute cache
const FALLBACK_CACHE_TTL_MS = 10_000; // 10 second cache for fallback (retry sooner)
const TIMEOUT_FALLBACK_CACHE_TTL_MS = 60_000; // 1 minute fallback when shell startup hangs
const SHELL_ENV_TIMEOUT_MS = 8_000;
let fallbackCacheTtlMs = FALLBACK_CACHE_TTL_MS;
let cacheGeneration = 0;

// Track PATH fix state for macOS GUI app PATH fix
let pathFixAttempted = false;
let pathFixSucceeded = false;

class ShellEnvTimeoutError extends Error {
	constructor(timeoutMs: number) {
		super(`[shell-env] Timed out after ${timeoutMs}ms`);
	}
}

async function getShellEnvWithTimeout(): Promise<Record<string, string>> {
	let timeoutId: ReturnType<typeof setTimeout> | undefined;
	try {
		return (await Promise.race([
			shellEnv() as Promise<Record<string, string>>,
			new Promise<never>((_resolve, reject) => {
				timeoutId = setTimeout(() => {
					reject(new ShellEnvTimeoutError(SHELL_ENV_TIMEOUT_MS));
				}, SHELL_ENV_TIMEOUT_MS);
			}),
		])) as Record<string, string>;
	} finally {
		if (timeoutId !== undefined) {
			clearTimeout(timeoutId);
		}
	}
}

interface GetShellEnvironmentOptions {
	forceRefresh?: boolean;
}

let inFlightRefresh: Promise<Record<string, string>> | null = null;

function refreshShellEnvironment(): Promise<Record<string, string>> {
	if (inFlightRefresh) return inFlightRefresh;
	const refresh = loadShellEnvironment().finally(() => {
		if (inFlightRefresh === refresh) inFlightRefresh = null;
	});
	inFlightRefresh = refresh;
	return refresh;
}

async function loadShellEnvironment(): Promise<Record<string, string>> {
	const generation = cacheGeneration;
	try {
		const env = await getShellEnvWithTimeout();
		if (generation === cacheGeneration) {
			cachedEnv = env;
			cacheTime = Date.now();
			isFallbackCache = false;
			fallbackCacheTtlMs = FALLBACK_CACHE_TTL_MS;
		}
		return env;
	} catch (error) {
		const isTimeout = error instanceof ShellEnvTimeoutError;
		console.warn(
			`[shell-env] Failed to get shell environment${isTimeout ? " (timed out)" : ""}: ${error}. Falling back to process.env`,
		);
		const fallback = copyStringEnv();
		augmentPathForMacOS(fallback);
		if (generation === cacheGeneration) {
			// A failed refresh must not replace an env that a real shell produced.
			if (!cachedEnv || isFallbackCache) {
				cachedEnv = fallback;
				isFallbackCache = true;
			}
			cacheTime = Date.now();
			fallbackCacheTtlMs = isTimeout
				? TIMEOUT_FALLBACK_CACHE_TTL_MS
				: FALLBACK_CACHE_TTL_MS;
		}
		return cachedEnv ?? fallback;
	}
}

/**
 * Gets the full shell environment using sindresorhus/shell-env.
 * Spawns an interactive login shell (-ilc) to capture PATH from ALL configs:
 * - .zprofile/.profile (login): homebrew, system PATH
 * - .zshrc/.bashrc (interactive): nvm, volta, fnm, pnpm, etc.
 *
 * Concurrent callers share one shell. An expired cache is returned as is
 * while one shell refreshes it; only forceRefresh waits for the new value.
 */
export async function getShellEnvironment(
	options?: GetShellEnvironmentOptions,
): Promise<Record<string, string>> {
	if (options?.forceRefresh || !cachedEnv) {
		return { ...(await refreshShellEnvironment()) };
	}
	const ttl = isFallbackCache ? fallbackCacheTtlMs : CACHE_TTL_MS;
	if (Date.now() - cacheTime >= ttl) {
		void refreshShellEnvironment();
	}
	return { ...cachedEnv };
}

const COMMON_MACOS_PATHS = [
	"/opt/homebrew/bin",
	"/opt/homebrew/sbin",
	"/usr/local/bin",
	"/usr/local/sbin",
];

/**
 * On macOS, Electron GUI apps get a minimal PATH that may exclude
 * Homebrew and other user-installed tool directories. Augment with
 * well-known locations so git and similar binaries can be found.
 */
export function augmentPathForMacOS(
	env: Record<string, string>,
	platform: NodeJS.Platform = process.platform,
): void {
	if (platform !== "darwin") return;
	const currentPath = env.PATH ?? "";
	const currentEntries = currentPath.split(":").filter(Boolean);
	const pathEntries = new Set(currentEntries);
	const missingPaths = COMMON_MACOS_PATHS.filter(
		(path) => !pathEntries.has(path),
	);
	env.PATH = [...missingPaths, currentPath].filter(Boolean).join(":");
}

/**
 * Clears the cached shell environment.
 * Useful for testing or when environment changes are expected.
 */
export function clearShellEnvCache(): void {
	cacheGeneration++;
	inFlightRefresh = null;
	cachedEnv = null;
	cacheTime = 0;
	isFallbackCache = false;
	fallbackCacheTtlMs = FALLBACK_CACHE_TTL_MS;
	pathFixAttempted = false;
	pathFixSucceeded = false;
}

function copyStringEnv(
	baseEnv: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
	const env: Record<string, string> = {};

	for (const [key, value] of Object.entries(baseEnv)) {
		if (typeof value === "string") {
			env[key] = value;
		}
	}

	return env;
}

/**
 * Returns process env merged with missing variables from the user's shell.
 * Existing values always win so Electron/app-managed vars remain intact.
 */
export async function getProcessEnvWithShellEnv(
	baseEnv: NodeJS.ProcessEnv = process.env,
	shellEnvResult?: Record<string, string>,
): Promise<Record<string, string>> {
	const env = copyStringEnv(baseEnv);
	const resolvedShellEnv = shellEnvResult ?? (await getShellEnvironment());

	for (const [key, value] of Object.entries(resolvedShellEnv)) {
		if (!(key in env)) {
			env[key] = value;
		}
	}

	return env;
}

/**
 * Returns process env merged with login-shell PATH.
 * Use this for child processes that should resolve binaries exactly
 * as they do in an interactive terminal.
 */
export async function getProcessEnvWithShellPath(
	baseEnv: NodeJS.ProcessEnv = process.env,
	options?: GetShellEnvironmentOptions,
): Promise<Record<string, string>> {
	const shellEnvResult = await getShellEnvironment(options);
	const env = await getProcessEnvWithShellEnv(baseEnv, shellEnvResult);

	const shellPath = shellEnvResult.PATH || shellEnvResult.Path;
	if (shellPath) {
		env.PATH = shellPath;
		if (
			process.platform === "win32" ||
			"Path" in baseEnv ||
			"Path" in shellEnvResult
		) {
			env.Path = shellPath;
		}
	}

	// A truncated login-shell PATH still needs homebrew/common dirs so git resolves; matches terminal behavior.
	augmentPathForMacOS(env);

	return env;
}

export async function getToolEnv(
	baseEnv: NodeJS.ProcessEnv = process.env,
): Promise<Record<string, string>> {
	return withAppToolsOnPath(await getProcessEnvWithShellPath(baseEnv));
}

/**
 * Execute a command, retrying once with shell environment if it fails with ENOENT.
 * On macOS, GUI apps launched from Finder/Dock get minimal PATH that excludes
 * homebrew and other user-installed tools. This lazily derives the user's
 * shell environment only when needed, then persists the fix to process.env.PATH.
 */
export async function execWithShellEnv(
	cmd: string,
	args: string[],
	options?: Omit<ExecFileOptionsWithStringEncoding, "encoding">,
): Promise<{ stdout: string; stderr: string }> {
	const baseEnv = options?.env
		? { ...process.env, ...options.env }
		: process.env;

	try {
		return await execFileAsync(cmd, args, {
			...options,
			encoding: "utf8",
			env: withAppToolsOnPath(await getProcessEnvWithShellEnv(baseEnv)),
		});
	} catch (error) {
		// Only retry on ENOENT (command not found), only on macOS
		// Skip if we've already successfully fixed PATH, or if a fix attempt is in progress
		if (
			process.platform !== "darwin" ||
			pathFixSucceeded ||
			pathFixAttempted ||
			!(error instanceof Error) ||
			!("code" in error) ||
			error.code !== "ENOENT"
		) {
			throw error;
		}

		pathFixAttempted = true;
		console.log("[shell-env] Command not found, deriving shell environment");

		try {
			const shellEnvResult = await getShellEnvironment({ forceRefresh: true });
			const mergedShellEnv = await getProcessEnvWithShellEnv(
				baseEnv,
				shellEnvResult,
			);

			// Retry with fixed env (respect caller's other env vars, force PATH if present)
			const retryEnv = withAppToolsOnPath(
				shellEnvResult.PATH
					? { ...mergedShellEnv, PATH: shellEnvResult.PATH }
					: mergedShellEnv,
			);

			const result = await execFileAsync(cmd, args, {
				...options,
				encoding: "utf8",
				env: retryEnv,
			});

			// Persist the fix to process.env only after the retry succeeds.
			if (shellEnvResult.PATH) {
				process.env.PATH = shellEnvResult.PATH;
				pathFixSucceeded = true;
				console.log("[shell-env] Fixed process.env.PATH for GUI app");
			}
			pathFixAttempted = false;
			return result;
		} catch (retryError) {
			// Shell env derivation or retry failed - allow future retries
			pathFixAttempted = false;
			pathFixSucceeded = false;
			console.error("[shell-env] Retry failed:", retryError);
			throw retryError;
		}
	}
}

/**
 * Enriches the running process environment with missing values from the user's
 * interactive shell so later child processes inherit tokens and similar vars.
 */
export async function applyShellEnvToProcess(
	targetEnv: NodeJS.ProcessEnv = process.env,
	shellEnvResult?: Record<string, string>,
): Promise<void> {
	const mergedEnv = await getProcessEnvWithShellEnv(targetEnv, shellEnvResult);

	for (const [key, value] of Object.entries(mergedEnv)) {
		if (typeof targetEnv[key] !== "string") {
			targetEnv[key] = value;
		}
	}
}
