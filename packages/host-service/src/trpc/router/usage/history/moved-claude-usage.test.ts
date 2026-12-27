import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	readMovedClaudeKeys,
	recordMovedClaudeUsage,
} from "./moved-claude-usage";

const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function transcript(...messageIds: string[]): string {
	return messageIds
		.map((id) =>
			JSON.stringify({
				type: "assistant",
				requestId: `req-${id}`,
				message: { id, usage: { output_tokens: 1 } },
			}),
		)
		.join("\n");
}

describe("moved Claude usage", () => {
	let projects: string;

	beforeEach(() => {
		projects = join(mkdtempSync(join(tmpdir(), "moved-usage-")), "projects");
		mkdirSync(projects);
	});
	afterEach(() =>
		rmSync(join(projects, ".."), { recursive: true, force: true }),
	);

	test("a host that never had the session skips all of its moved history", async () => {
		await recordMovedClaudeUsage(projects, SESSION, [transcript("a", "b")]);
		expect([...(await readMovedClaudeKeys(projects))].sort()).toEqual([
			"a|req-a",
			"b|req-b",
		]);
	});

	test("a session moved back keeps the history this host made itself", async () => {
		const laptopProject = join(projects, "-repo");
		mkdirSync(join(laptopProject, SESSION, "subagents"), { recursive: true });
		writeFileSync(join(laptopProject, `${SESSION}.jsonl`), transcript("a"));
		writeFileSync(
			join(laptopProject, SESSION, "subagents", "agent-1.jsonl"),
			transcript("sub"),
		);

		await recordMovedClaudeUsage(projects, SESSION, [
			transcript("a", "box-1"),
			transcript("sub", "box-sub"),
		]);
		await recordMovedClaudeUsage(projects, SESSION, [
			transcript("a", "box-1", "box-2"),
		]);

		expect([...(await readMovedClaudeKeys(projects))].sort()).toEqual([
			"box-1|req-box-1",
			"box-2|req-box-2",
			"box-sub|req-box-sub",
		]);
	});

	test("reads nothing when no session was moved in", async () => {
		expect((await readMovedClaudeKeys(projects)).size).toBe(0);
	});
});
