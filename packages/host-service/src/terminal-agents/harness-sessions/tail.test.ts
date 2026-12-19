import { afterEach, describe, expect, spyOn, test } from "bun:test";
import * as fs from "node:fs";
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readTurnsForHandoff, readTurnsFromTail } from "./tail";

const created: string[] = [];

afterEach(() => {
	for (const path of created.splice(0)) {
		rmSync(path, { recursive: true, force: true });
	}
});

const MB = 1024 * 1024;
const lines = (raw: string) => raw.split("\n").filter(Boolean);

function seedFile(body: string): string {
	const dir = mkdtempSync(join(tmpdir(), "tail-fixture-"));
	created.push(dir);
	const path = join(dir, "session.jsonl");
	writeFileSync(path, body);
	return path;
}

describe("readTurnsFromTail", () => {
	test("rejoins a line the first read cut in half", () => {
		const straddling = `straddle-${"s".repeat(2_000)}`;
		const path = seedFile(
			`oldest\n${straddling}\n${"f".repeat(4 * MB - 1_000)}\nnewest\n`,
		);

		expect(readTurnsFromTail(path, 10 * MB, lines)?.split("\n\n")).toEqual([
			"oldest",
			straddling,
			"f".repeat(4 * MB - 1_000),
			"newest",
		]);
	});

	test("reads each byte of the file once however far it widens", () => {
		const path = seedFile(`${"x".repeat(1023)}\n`.repeat(10 * 1024));
		const realRead = fs.readSync;
		let bytesRead = 0;
		const read = spyOn(fs, "readSync").mockImplementation(((
			...args: Parameters<typeof fs.readSync>
		) => {
			const count = realRead(...args);
			bytesRead += count;
			return count;
		}) as typeof fs.readSync);
		try {
			readTurnsFromTail(path, Number.POSITIVE_INFINITY, lines);
		} finally {
			read.mockRestore();
		}
		expect(bytesRead).toBe(10 * MB);
	});

	test("stops once the budget is filled", () => {
		const path = seedFile(`${"old\n".repeat(2 * MB)}${"new\n".repeat(1_000)}`);
		const turns = readTurnsFromTail(path, 100, lines)?.split("\n\n") ?? [];
		expect(turns.at(-1)).toBe("new");
		expect(turns.length).toBeLessThan(2 * MB);
	});

	test("keeps the earlier reads when a wider read comes back short", () => {
		const path = seedFile(`older\n${"f".repeat(5 * MB)}\nnewest\n`);
		const realRead = fs.readSync;
		let reads = 0;
		const read = spyOn(fs, "readSync").mockImplementation(((
			...args: Parameters<typeof fs.readSync>
		) => {
			const count = realRead(...args);
			return ++reads > 1 ? Math.floor(count / 2) : count;
		}) as typeof fs.readSync);
		try {
			expect(readTurnsFromTail(path, 10 * MB, lines)).toBe("newest");
		} finally {
			read.mockRestore();
		}
	});

	test("reads no stale bytes when the file shrinks between stat and read", () => {
		const path = seedFile("y".repeat(10_000));
		const realRead = fs.readSync;
		const read = spyOn(fs, "readSync").mockImplementation(((
			...args: Parameters<typeof fs.readSync>
		) => {
			truncateSync(path, 0);
			return realRead(...args);
		}) as typeof fs.readSync);
		try {
			expect(readTurnsFromTail(path, 100, lines)).toBeNull();
		} finally {
			read.mockRestore();
		}
	});
});

describe("readTurnsForHandoff", () => {
	test("keeps short sessions whole without inserting an omission marker", () => {
		const path = seedFile("User: initial goal\nAssistant: reply\n");
		const result = readTurnsForHandoff(path, 1_000, lines);
		expect(result).toBe("User: initial goal\n\nAssistant: reply");
	});

	test("preserves opening request and correction turns alongside newest tail when budget is exceeded", () => {
		const middle = Array.from(
			{ length: 40 },
			(_, i) => `Assistant: intermediate analysis block ${i} ${"x".repeat(60)}`,
		);
		const path = seedFile(
			[
				"User: ORIGINAL-GOAL build oauth login flow",
				"Assistant: initial plan",
				"User: Actually use httpOnly cookies instead of localStorage",
				...middle,
				"User: final verification question",
				"Assistant: all oauth tests pass",
			].join("\n"),
		);

		const result = readTurnsForHandoff(path, 1_200, lines);
		expect(result).toBeDefined();
		if (!result) throw new Error("Expected handoff text");
		expect(result.length).toBeLessThanOrEqual(1_200);
		expect(result).toContain("User: ORIGINAL-GOAL build oauth login flow");
		expect(result).toContain(
			"User: Actually use httpOnly cookies instead of localStorage",
		);
		expect(result).toContain("[earlier middle turns omitted]");
		expect(result).toContain("Assistant: all oauth tests pass");
		expect(result).not.toContain("intermediate analysis block 10 ");
	});

	test("prioritizes opening correction words like 'Actually' ahead of ordinary follow-ups under tight head budgets", () => {
		const middle = Array.from(
			{ length: 20 },
			(_, i) => `Assistant: intermediate step ${i} ${"x".repeat(60)}`,
		);
		const path = seedFile(
			[
				"User: ORIGINAL-GOAL build search index",
				`User: ordinary background note ${"a".repeat(80)}`,
				"User: Actually use SQLite.",
				...middle,
				"Assistant: index queries pass",
			].join("\n"),
		);

		const result = readTurnsForHandoff(path, 600, lines);
		expect(result).toBeDefined();
		if (!result) throw new Error("Expected handoff text");
		expect(result.length).toBeLessThanOrEqual(600);
		expect(result).toContain("User: ORIGINAL-GOAL build search index");
		expect(result).toContain("User: Actually use SQLite.");
		expect(result).toContain("Assistant: index queries pass");
	});

	test("keeps a large opening user record that spans the start of the tail window", () => {
		const bigOpening = `User: OPENING-BOUNDARY ${"b".repeat(80 * 1024)}`;
		const tail = Array.from(
			{ length: 20 },
			(_, i) => `Assistant: tail turn ${i} ${"z".repeat(400)}`,
		);
		const path = seedFile([bigOpening, ...tail].join("\n"));

		const result = readTurnsForHandoff(path, 4_000, lines);
		expect(result).toBeDefined();
		if (!result) throw new Error("Expected handoff text");
		expect(result.length).toBeLessThanOrEqual(4_000);
		expect(result).toContain("User: OPENING-BOUNDARY ");
		expect(result).toContain("[earlier middle turns omitted]");
		expect(result).toContain("Assistant: tail turn 19 ");
	});

	test("safely truncates an oversized opening prompt without splitting surrogate pairs", () => {
		const emojiPrompt = `User: ${"\u{1F600}".repeat(500)}`;
		const path = seedFile(
			[
				emojiPrompt,
				...Array.from(
					{ length: 20 },
					(_, i) => `Assistant: step ${i} ${"y".repeat(60)}`,
				),
				"Assistant: latest state",
			].join("\n"),
		);

		const result = readTurnsForHandoff(path, 800, lines);
		expect(result).toBeDefined();
		if (!result) throw new Error("Expected handoff text");
		expect(result.length).toBeLessThanOrEqual(800);
		expect(result).toContain("User: ");
		expect(result).toContain("Assistant: latest state");
		expect(
			/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(
				result,
			),
		).toBe(false);
	});
});
