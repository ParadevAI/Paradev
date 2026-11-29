import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Real path when the dir exists, plain resolution otherwise — a symlink
 * alias of a protected dir must compare equal to it. */
export function canonical(target: string): string {
	try {
		return fs.realpathSync(target);
	} catch {
		return path.resolve(target);
	}
}

/**
 * The Codex home the CLI uses with no Superset involvement.
 *
 * `CODEX_HOME` is honoured only when the user set it themselves. Superset
 * injects that same variable into every terminal and agent launch from the
 * Usage tab's account pointer, and any process started from such a terminal
 * inherits it — a host-service restarted from a Superset terminal included.
 * Trusting it there is circular: the selected profile would masquerade as the
 * system default, so provisioning would share config *out of* the profile and
 * `discoverCodexHomes` would label it `selection: null`. The
 * `SUPERSET_DEFAULT_CODEX_HOME` twin exists precisely to mark our own
 * injection. `SUPERSET_AMBIENT_CODEX_HOME` preserves the actual default when
 * that default was itself a custom CODEX_HOME, so a nested host-service can
 * distinguish the selected profile from the user's real home.
 */
export function resolveAmbientCodexHome(
	homeDir: string = os.homedir(),
	env: NodeJS.ProcessEnv = process.env,
): string {
	const fromEnv = env.CODEX_HOME?.trim();
	const supersetInjected = env.SUPERSET_DEFAULT_CODEX_HOME?.trim();
	const preservedAmbient = env.SUPERSET_AMBIENT_CODEX_HOME?.trim();
	if (
		fromEnv &&
		(!supersetInjected || canonical(fromEnv) !== canonical(supersetInjected))
	) {
		return path.resolve(fromEnv);
	}
	if (preservedAmbient) return path.resolve(preservedAmbient);
	return path.join(homeDir, ".codex");
}

/**
 * The `.claude.json` the CLI reads with no Superset involvement, by the same
 * rule as {@link resolveAmbientCodexHome}. Unset means `~/.claude.json`.
 */
export function resolveAmbientClaudeStatePath(
	homeDir: string = os.homedir(),
	env: NodeJS.ProcessEnv = process.env,
): string {
	const fromEnv = env.CLAUDE_CONFIG_DIR?.trim();
	const supersetInjected = env.SUPERSET_DEFAULT_CLAUDE_CONFIG_DIR?.trim();
	if (
		fromEnv &&
		(!supersetInjected || canonical(fromEnv) !== canonical(supersetInjected))
	) {
		return path.join(path.resolve(fromEnv), ".claude.json");
	}
	const preservedAmbient = env.SUPERSET_AMBIENT_CLAUDE_CONFIG_DIR?.trim();
	if (preservedAmbient)
		return path.join(path.resolve(preservedAmbient), ".claude.json");
	return path.join(homeDir, ".claude.json");
}
