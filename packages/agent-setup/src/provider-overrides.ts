import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

async function hasSetting(file: string, matches: (line: string) => boolean) {
	try {
		const info = await stat(file);
		if (!info.isFile() || info.size > 1024 * 1024) return true;
		return (await readFile(file, "utf8")).split("\n").some(matches);
	} catch (error) {
		return (error as NodeJS.ErrnoException).code !== "ENOENT";
	}
}

// The wrappers preserve user providers even when a managed account is the default.
export async function hasProviderOverride(
	agent: "claude" | "codex",
	env: NodeJS.ProcessEnv,
	cwd: string,
) {
	const home = env.HOME || homedir();
	if (agent === "codex") {
		if (env.OPENAI_BASE_URL) return true;
		return hasSetting(
			join(env.CODEX_HOME || join(home, ".codex"), "config.toml"),
			(line) =>
				/^\s*model_provider\s*=/.test(line) &&
				!/^\s*model_provider\s*=\s*("openai"|'openai')\s*(#.*)?$/.test(line),
		);
	}
	if (
		(env.ANTHROPIC_BASE_URL &&
			env.ANTHROPIC_BASE_URL !== env.SUPERSET_ROUTED_ANTHROPIC_BASE_URL) ||
		env.CLAUDE_CODE_USE_BEDROCK ||
		env.CLAUDE_CODE_USE_VERTEX ||
		env.CLAUDE_CODE_USE_FOUNDRY
	)
		return true;
	const files = [
		join(env.CLAUDE_CONFIG_DIR || join(home, ".claude"), "settings.json"),
		join(cwd, ".claude", "settings.json"),
		join(cwd, ".claude", "settings.local.json"),
		"/Library/Application Support/ClaudeCode/managed-settings.json",
		"/etc/claude-code/managed-settings.json",
	];
	const own =
		/"(apiKeyHelper|ANTHROPIC_(BASE_URL|AUTH_TOKEN|API_KEY)|CLAUDE_CODE_USE_[A-Z]+)"\s*:/;
	return (
		await Promise.all(
			files.map((file) => hasSetting(file, (line) => own.test(line))),
		)
	).some(Boolean);
}
