import {
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { REPLY_NOTE } from "@superset/dev-runtime/prompt";

/** The prompt's reader for the Dev's folder on this box's disk. */
export const readAgentFile = (path: string): string | null =>
	existsSync(path) ? readFileSync(path, "utf8") : null;

/**
 * Moves a folder's `AGENT.md` (its name before AGENTS.md) to `AGENTS.md`, once per box start. A rename, so the file is
 * never half there; when both exist, AGENTS.md is the one the Dev keeps and the old file stays untouched.
 */
export function migrateOwnerNotes(
	agentDir: string,
	log: (line: string) => void = console.log,
): void {
	const old = join(agentDir, "AGENT.md");
	if (!existsSync(old)) return;
	const path = join(agentDir, "AGENTS.md");
	if (existsSync(path)) {
		log(`dev-runner: ${old} left as it is: ${path} already exists`);
		return;
	}
	renameSync(old, path);
	log(`dev-runner: moved ${old} to ${path}`);
}

/** Set once the note was given, so a Dev (or its owner) that later edits it out isn't given it again. */
const REPLY_NOTE_MARKER = join(".dev", "reply-note-added");

/**
 * Adds REPLY_NOTE to the end of `AGENTS.md` (creating it if need be), once per Dev, at box start: owners found they
 * had to tell each Dev this once, so every Dev starts out told. A file that already mentions `dev reply` is
 * left as it is. Written whole through a rename, so the file is never half there.
 */
export function addReplyNote(
	agentDir: string,
	log: (line: string) => void = console.log,
): void {
	const marker = join(agentDir, REPLY_NOTE_MARKER);
	if (existsSync(marker)) return;
	const path = join(agentDir, "AGENTS.md");
	const notes = existsSync(path) ? readFileSync(path, "utf8").trimEnd() : "";
	if (!notes.includes("dev reply")) {
		const tmp = `${path}.tmp`;
		writeFileSync(
			tmp,
			notes ? `${notes}\n\n${REPLY_NOTE}\n` : `${REPLY_NOTE}\n`,
		);
		renameSync(tmp, path);
		log(`dev-runner: added the reply note to ${path}`);
	}
	mkdirSync(dirname(marker), { recursive: true });
	writeFileSync(marker, "");
}
