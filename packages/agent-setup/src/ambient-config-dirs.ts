import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// An overridden homeDir (tests) never sees the real process env.
export function envForHome(options: {
	homeDir?: string;
	env?: NodeJS.ProcessEnv;
}): NodeJS.ProcessEnv {
	return options.env ?? (options.homeDir === undefined ? process.env : {});
}

export function canonical(target: string): string {
	try {
		return fs.realpathSync(target);
	} catch {
		return path.resolve(target);
	}
}

// A CODEX_HOME equal to SUPERSET_DEFAULT_CODEX_HOME is Paradev's account injection, not the user's.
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

// A CLAUDE_CONFIG_DIR equal to SUPERSET_DEFAULT_CLAUDE_CONFIG_DIR is Paradev's account injection, not the user's.
function ambientClaudeConfigDirFromEnv(
	env: NodeJS.ProcessEnv,
): string | undefined {
	const fromEnv = env.CLAUDE_CONFIG_DIR?.trim();
	const supersetInjected = env.SUPERSET_DEFAULT_CLAUDE_CONFIG_DIR?.trim();
	if (
		fromEnv &&
		(!supersetInjected || canonical(fromEnv) !== canonical(supersetInjected))
	) {
		return path.resolve(fromEnv);
	}
	const preservedAmbient = env.SUPERSET_AMBIENT_CLAUDE_CONFIG_DIR?.trim();
	return preservedAmbient ? path.resolve(preservedAmbient) : undefined;
}

export function resolveAmbientClaudeConfigDir(
	homeDir: string = os.homedir(),
	env: NodeJS.ProcessEnv = process.env,
): string {
	return ambientClaudeConfigDirFromEnv(env) ?? path.join(homeDir, ".claude");
}

export function resolveAmbientClaudeStatePath(
	homeDir: string = os.homedir(),
	env: NodeJS.ProcessEnv = process.env,
): string {
	const configDir = ambientClaudeConfigDirFromEnv(env);
	return configDir
		? path.join(configDir, ".claude.json")
		: path.join(homeDir, ".claude.json");
}
