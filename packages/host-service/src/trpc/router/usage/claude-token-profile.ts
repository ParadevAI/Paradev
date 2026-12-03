import {
	chmod,
	mkdir,
	readFile,
	rename,
	stat,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { CLAUDE_OAUTH_TOKEN_FILE } from "@superset/agent-setup";

const LABEL_FILE = ".superset-account-label";
const MAX_LABEL_BYTES = 256;
const TOKEN_PREFIX = "sk-ant-oat01-";

export function isClaudeSetupToken(value: string): boolean {
	return value.startsWith(TOKEN_PREFIX) && !/\s/.test(value);
}

async function writePrivateFile(path: string, content: string): Promise<void> {
	const temp = `${path}.${process.pid}.tmp`;
	await writeFile(temp, content, { mode: 0o600 });
	await chmod(temp, 0o600);
	await rename(temp, path);
}

/** Stores a `claude setup-token` token in a profile dir; the agent wrapper
 * hands it to Claude Code at launch. */
export async function writeClaudeTokenProfile(
	configDir: string,
	token: string,
	label: string,
): Promise<void> {
	await mkdir(configDir, { recursive: true, mode: 0o700 });
	await writePrivateFile(join(configDir, CLAUDE_OAUTH_TOKEN_FILE), token);
	await writeFile(join(configDir, LABEL_FILE), label);
}

/** The label of a token profile, or null when the dir holds no token. The
 * token itself is never read here. */
export async function readClaudeTokenProfile(
	configDir: string,
): Promise<{ label: string | null } | null> {
	try {
		const info = await stat(join(configDir, CLAUDE_OAUTH_TOKEN_FILE));
		if (!info.isFile()) return null;
	} catch {
		return null;
	}
	try {
		const raw = await readFile(join(configDir, LABEL_FILE), "utf-8");
		const label = raw.slice(0, MAX_LABEL_BYTES).trim();
		return { label: label || null };
	} catch {
		return { label: null };
	}
}

export async function readClaudeToken(
	configDir: string,
): Promise<string | null> {
	try {
		const token = (
			await readFile(join(configDir, CLAUDE_OAUTH_TOKEN_FILE), "utf-8")
		).trim();
		return isClaudeSetupToken(token) ? token : null;
	} catch {
		return null;
	}
}
