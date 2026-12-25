import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { mergeRecords } from "@superset/chat-runtime";
import { parse, TomlError } from "smol-toml";

type Table = Record<string, unknown>;

// `--dangerously-skip-permissions` wins over the `--permission-mode` a chat sets,
// and `--continue` conflicts with the session id a chat starts with.
const CHAT_OWNED_CLAUDE_FLAGS = new Set([
	"--dangerously-skip-permissions",
	"--continue",
	"-c",
]);

/** `session/new` `_meta` that makes claude-agent-acp start `claude` with these args. */
export function claudeSessionMeta(args: string[]): Table | undefined {
	const executableArgs = args.filter(
		(arg) => !CHAT_OWNED_CLAUDE_FLAGS.has(arg),
	);
	return executableArgs.length > 0
		? { claudeCode: { options: { executableArgs } } }
		: undefined;
}

/** Codex reads a `-c` value that is not TOML as a plain string. */
function parseOverride(override: string): Table {
	try {
		return parse(override);
	} catch (error) {
		const separator = override.indexOf("=");
		if (!(error instanceof TomlError) || separator < 0) throw error;
		const value = JSON.stringify(override.slice(separator + 1).trim());
		return parse(`${override.slice(0, separator)}=${value}`);
	}
}

async function readProfile(codexHome: string, name: string): Promise<Table> {
	try {
		return parse(
			await readFile(join(codexHome, `${name}.config.toml`), "utf8"),
		);
	} catch (error) {
		// Codex starts without a profile file that does not exist.
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
		throw error;
	}
}

/**
 * The `CODEX_CONFIG` for codex-acp that says what these args say. The adapter
 * runs `codex app-server`, which takes no args from us and rejects `--profile`.
 */
export async function codexConfigFromArgs(
	args: string[],
	env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
	const { values } = parseArgs({
		args,
		strict: false,
		options: {
			config: { type: "string", short: "c", multiple: true },
			enable: { type: "string", multiple: true },
			disable: { type: "string", multiple: true },
			model: { type: "string", short: "m" },
			profile: { type: "string", short: "p" },
		},
	});
	const strings = (value: unknown) =>
		[value].flat().filter((entry) => typeof entry === "string");
	const features = [
		...strings(values.enable).map((name) => [name, true]),
		...strings(values.disable).map((name) => [name, false]),
	];
	const layers: Table[] = [
		...(await Promise.all(
			strings(values.profile).map((name) =>
				readProfile(env.CODEX_HOME || join(homedir(), ".codex"), name),
			),
		)),
		...strings(values.config).map(parseOverride),
		...(features.length > 0
			? [{ features: Object.fromEntries(features) }]
			: []),
		...strings(values.model).map((model) => ({ model })),
	];
	if (layers.length === 0) return env.CODEX_CONFIG;
	return JSON.stringify(
		layers.reduce(mergeRecords, JSON.parse(env.CODEX_CONFIG || "{}")),
	);
}
