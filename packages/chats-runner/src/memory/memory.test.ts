import { describe, expect, test } from "bun:test";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REPLY_NOTE } from "@superset/dev-runtime/prompt";
import { addReplyNote, migrateOwnerNotes, readAgentFile } from "./memory.ts";

describe("moving AGENT.md to AGENTS.md at box start", () => {
	test("the old file is renamed, once: a second start changes nothing", () => {
		const dir = mkdtempSync(join(tmpdir(), "runner-migrate-"));
		writeFileSync(join(dir, "AGENT.md"), "Track spending.");
		const logs: string[] = [];
		migrateOwnerNotes(dir, (line) => logs.push(line));
		expect(existsSync(join(dir, "AGENT.md"))).toBe(false);
		expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe(
			"Track spending.",
		);
		migrateOwnerNotes(dir, (line) => logs.push(line));
		expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe(
			"Track spending.",
		);
		expect(logs).toEqual([
			`dev-runner: moved ${join(dir, "AGENT.md")} to ${join(dir, "AGENTS.md")}`,
		]);
		rmSync(dir, { recursive: true, force: true });
	});

	test("with both files, AGENTS.md is kept and AGENT.md left untouched", () => {
		const dir = mkdtempSync(join(tmpdir(), "runner-migrate-both-"));
		writeFileSync(join(dir, "AGENT.md"), "old");
		writeFileSync(join(dir, "AGENTS.md"), "new");
		const logs: string[] = [];
		migrateOwnerNotes(dir, (line) => logs.push(line));
		expect(readFileSync(join(dir, "AGENT.md"), "utf8")).toBe("old");
		expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe("new");
		expect(logs).toHaveLength(1);
		rmSync(dir, { recursive: true, force: true });
	});

	test("a folder with neither stays empty and says nothing", () => {
		const dir = mkdtempSync(join(tmpdir(), "runner-migrate-none-"));
		const logs: string[] = [];
		migrateOwnerNotes(dir, (line) => logs.push(line));
		expect(existsSync(join(dir, "AGENTS.md"))).toBe(false);
		expect(logs).toEqual([]);
		rmSync(dir, { recursive: true, force: true });
	});
});

describe("the reply note in AGENTS.md", () => {
	const fresh = (name: string) =>
		mkdtempSync(join(tmpdir(), `runner-reply-${name}-`));

	test("is added once to the end of the owner's notes; edited out, it doesn't come back", () => {
		const dir = fresh("once");
		writeFileSync(join(dir, "AGENTS.md"), "You track alice's spending.\n");
		const logs: string[] = [];
		addReplyNote(dir, (line) => logs.push(line));
		expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe(
			`You track alice's spending.\n\n${REPLY_NOTE}\n`,
		);
		writeFileSync(join(dir, "AGENTS.md"), "You track alice's spending.\n");
		addReplyNote(dir, (line) => logs.push(line));
		expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe(
			"You track alice's spending.\n",
		);
		expect(logs).toEqual([
			`dev-runner: added the reply note to ${join(dir, "AGENTS.md")}`,
		]);
		rmSync(dir, { recursive: true, force: true });
	});

	test("a Dev with no notes yet gets a file with the note alone", () => {
		const dir = fresh("new");
		addReplyNote(dir, () => {});
		expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe(
			`${REPLY_NOTE}\n`,
		);
		rmSync(dir, { recursive: true, force: true });
	});

	test("notes that already say to use dev reply are left as they are", () => {
		const dir = fresh("told");
		writeFileSync(join(dir, "AGENTS.md"), "- Always answer with dev reply.\n");
		const logs: string[] = [];
		addReplyNote(dir, (line) => logs.push(line));
		expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe(
			"- Always answer with dev reply.\n",
		);
		expect(logs).toEqual([]);
		rmSync(dir, { recursive: true, force: true });
	});
});

test("the disk reader gives a file's text, or null when there is none", () => {
	const dir = mkdtempSync(join(tmpdir(), "runner-read-"));
	writeFileSync(join(dir, "AGENTS.md"), "Track spending.");
	expect(readAgentFile(join(dir, "AGENTS.md"))).toBe("Track spending.");
	expect(readAgentFile(join(dir, "missing.md"))).toBeNull();
	rmSync(dir, { recursive: true, force: true });
});
