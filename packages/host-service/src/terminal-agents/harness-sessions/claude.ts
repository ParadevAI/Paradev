import { existsSync, readdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { claudeProjectDirName } from "@superset/agent-setup/claude-project-links";
import { isFile } from "./is-file";
import type {
	HarnessEnv,
	HarnessSessionFiles,
	HarnessSessionQuery,
	HarnessSessionStore,
} from "./types";

/** Project directories scanned when looking a session up by id alone. */
const MAX_PROJECT_DIRS_SCANNED = 5000;

function defaultConfigDir(): string {
	return join(homedir(), ".claude");
}

/** Where the launch env tells Claude to keep its sessions. */
function configDir(env: HarnessEnv): string {
	return env?.CLAUDE_CONFIG_DIR?.trim() || defaultConfigDir();
}

function projectDir(root: string, worktreePath: string): string {
	let resolved = worktreePath;
	try {
		resolved = realpathSync(worktreePath);
	} catch {}
	return join(root, "projects", claudeProjectDirName(resolved));
}

function sessionFileName(sessionId: string): string {
	return `${sessionId}.jsonl`;
}

/** Where Claude, launched under `env` in `worktreePath`, reads a session from. */
export function claudeSessionPath(
	env: HarnessEnv,
	worktreePath: string,
	sessionId: string,
): string {
	return join(
		projectDir(configDir(env), worktreePath),
		sessionFileName(sessionId),
	);
}

function layoutPath(root: string, query: HarnessSessionQuery): string | null {
	if (!query.worktreePath) return null;
	const path = join(
		projectDir(root, query.worktreePath),
		sessionFileName(query.sessionId),
	);
	return isFile(path) ? path : null;
}

/**
 * Session ids are UUIDs, so `<id>.jsonl` in any project directory is the
 * session, wherever the agent started and however a future Claude names the
 * directory. `complete` is false when the scan hit its cap, and a miss then
 * proves nothing.
 */
function searchProjects(
	root: string,
	fileName: string,
): { path: string | null; complete: boolean } {
	const projectsDir = join(root, "projects");
	let entries: string[];
	try {
		entries = readdirSync(projectsDir);
	} catch {
		return { path: null, complete: false };
	}
	for (const entry of entries.slice(0, MAX_PROJECT_DIRS_SCANNED)) {
		const candidate = join(projectsDir, entry, fileName);
		if (isFile(candidate)) return { path: candidate, complete: true };
	}
	return {
		path: null,
		complete: entries.length <= MAX_PROJECT_DIRS_SCANNED,
	};
}

interface ClaudeEvent {
	type?: string;
	isMeta?: boolean;
	isSidechain?: boolean;
	isCompactSummary?: boolean;
	attachment?: {
		type?: string;
		commandMode?: string;
		prompt?: unknown;
	};
	message?: {
		role?: string;
		content?: string | Array<{ type?: string; text?: string }>;
	};
}

const BUILTIN_COMMANDS = new Set([
	"/add-dir",
	"/agents",
	"/clear",
	"/compact",
	"/config",
	"/context",
	"/cost",
	"/doctor",
	"/effort",
	"/exit",
	"/export",
	"/fast",
	"/help",
	"/hooks",
	"/ide",
	"/login",
	"/logout",
	"/mcp",
	"/memory",
	"/model",
	"/permissions",
	"/resume",
	"/status",
	"/usage",
	"/vim",
]);

function tagContent(text: string, name: string): string | null {
	const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(text);
	return match ? (match[1] ?? "").trim() : null;
}

function claudeUserText(raw: string): string | null {
	if (/^\[Request interrupted by user[^\]]*\]$/.test(raw)) return null;
	if (
		/^<(?:task-notification|agent-message|local-command-caveat|local-command-stdout|local-command-stderr|bash-stdout|bash-stderr)\b/.test(
			raw,
		)
	) {
		return null;
	}
	const command = tagContent(raw, "command-name");
	if (command !== null) {
		const args = tagContent(raw, "command-args");
		if (BUILTIN_COMMANDS.has(command) || !args) return null;
		return `${command} ${args}`;
	}
	const shell = tagContent(raw, "bash-input");
	if (shell !== null) return shell ? `! ${shell}` : null;
	const text = raw
		.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
		.trim();
	return text || null;
}

function textOf(event: ClaudeEvent): string | null {
	const content = event.message?.content;
	if (typeof content === "string") return content.trim() || null;
	if (!Array.isArray(content)) return null;
	const parts = content
		.filter((block) => block.type === "text" && block.text)
		.map((block) => (block.text ?? "").trim())
		.filter(Boolean);
	return parts.length > 0 ? parts.join("\n") : null;
}

function parseTurns(raw: string): string[] {
	const turns: string[] = [];
	for (const line of raw.split("\n")) {
		if (!line) continue;
		let event: ClaudeEvent;
		try {
			event = JSON.parse(line) as ClaudeEvent;
		} catch {
			continue; // a partially written final line, or one the tail cut
		}
		// Claude records consumed busy-session prompts as attachments. Queue
		// operations alone can describe input the user later removes.
		if (event.type === "attachment") {
			const attachment = event.attachment;
			if (
				attachment?.type === "queued_command" &&
				attachment.commandMode === "prompt" &&
				typeof attachment.prompt === "string" &&
				attachment.prompt.trim()
			) {
				const text = claudeUserText(attachment.prompt.trim());
				if (text) turns.push(`User: ${text}`);
			}
			continue;
		}
		if (event.type !== "user" && event.type !== "assistant") continue;
		if (event.isMeta || event.isSidechain || event.isCompactSummary) continue;
		const written = textOf(event);
		if (!written) continue;
		const text = event.type === "user" ? claudeUserText(written) : written;
		if (!text) continue;
		turns.push(`${event.type === "user" ? "User" : "Assistant"}: ${text}`);
	}
	return turns;
}

export const claudeSessionFiles: HarnessSessionFiles = {
	/**
	 * The launch env's store first, then the default one: a session started
	 * before the account switched keeps writing where it began.
	 */
	locate(query) {
		const roots = [...new Set([configDir(query.env), defaultConfigDir()])];
		for (const root of roots) {
			const found =
				layoutPath(root, query) ??
				searchProjects(root, sessionFileName(query.sessionId)).path;
			if (found) return found;
		}
		return null;
	},

	parseTurns,
};

export const claudeSessionStore: HarnessSessionStore = {
	/** Only the launch env's store: that is where a relaunch will look. */
	hasSession(query) {
		const root = configDir(query.env);
		if (!existsSync(root)) return null;
		if (layoutPath(root, query)) return true;
		const search = searchProjects(root, sessionFileName(query.sessionId));
		if (search.path) return true;
		// Absence is evidence only when the whole store was searched and the
		// worktree's own project directory is there to have held the file.
		if (!search.complete || !query.worktreePath) return null;
		return existsSync(projectDir(root, query.worktreePath)) ? false : null;
	},
};
