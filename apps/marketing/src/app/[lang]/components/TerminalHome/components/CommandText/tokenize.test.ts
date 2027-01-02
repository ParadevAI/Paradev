import { describe, expect, test } from "bun:test";
import { RACE_LOOP, UNIX_COMMANDS } from "../../commands";
import { tokenize } from "./tokenize";

const kinds = (command: string) =>
	tokenize(command)
		.filter(({ text }) => text.trim())
		.map(({ kind, text }) => [text, kind]);

describe("tokenize", () => {
	test("keeps every character", () => {
		for (const command of [
			RACE_LOOP,
			...UNIX_COMMANDS.map((entry) => entry.command),
		]) {
			const text = tokenize(command).map((token) => token.text);
			expect(text.join("")).toBe(command);
		}
	});

	test("names the parts of a command", () => {
		expect(
			kinds('paradev term read --workspace $ws --text "a b" | sh'),
		).toEqual([
			["paradev", "program"],
			["term", "text"],
			["read", "text"],
			["--workspace", "flag"],
			["$ws", "variable"],
			["--text", "flag"],
			['"a b"', "string"],
			["|", "operator"],
			["sh", "program"],
		]);
	});

	test("finds keywords only as whole words", () => {
		expect(kinds("for agent in info")).toEqual([
			["for", "keyword"],
			["agent", "text"],
			["in", "keyword"],
			["info", "text"],
		]);
	});
});
