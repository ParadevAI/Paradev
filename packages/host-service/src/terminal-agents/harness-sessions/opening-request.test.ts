import { afterEach, describe, expect, spyOn, test } from "bun:test";
import * as fs from "node:fs";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	boundTranscriptText,
	TERMINAL_HANDOFF_MAX_CHARS,
} from "@superset/shared/session-handoff";
import { claudeSessionFiles } from "./claude";
import { codexSessionFiles } from "./codex";
import {
	OMITTED_MIDDLE_NOTICE,
	readTurnsWithOpeningRequest,
} from "./opening-request";
import { readTurnsFromTail } from "./tail";

const created: string[] = [];

afterEach(() => {
	for (const path of created.splice(0)) {
		rmSync(path, { recursive: true, force: true });
	}
});

const parseCodex = codexSessionFiles.parseTurns as (raw: string) => string[];
const parseClaude = claudeSessionFiles.parseTurns as (raw: string) => string[];

function codexMessage(role: "user" | "assistant", text: string): string {
	return JSON.stringify({
		type: "response_item",
		payload: {
			type: "message",
			role,
			content: [{ type: role === "user" ? "input_text" : "output_text", text }],
		},
	});
}

function claudeMessage(
	type: "user" | "assistant",
	content: string,
	extra: Record<string, unknown> = {},
): string {
	return JSON.stringify({
		type,
		...extra,
		message: { role: type, content },
	});
}

function seedSession(lines: string[]): string {
	const dir = mkdtempSync(join(tmpdir(), "opening-request-fixture-"));
	created.push(dir);
	const path = join(dir, "rollout.jsonl");
	writeFileSync(path, `${lines.join("\n")}\n`);
	return path;
}

function longCodexSession(firstRequest: string, replies = 2_000): string[] {
	return [
		codexMessage("user", firstRequest),
		...Array.from({ length: replies }, (_, i) =>
			codexMessage("assistant", `step ${i} ${"x".repeat(40)}`),
		),
	];
}

const occurrences = (text: string, needle: string) =>
	text.split(needle).length - 1;

describe("readTurnsWithOpeningRequest", () => {
	test("keeps the opening request of a session longer than the budget", () => {
		const path = seedSession(
			longCodexSession("ORIGINAL-GOAL-MARKER fix the build"),
		);
		const max = TERMINAL_HANDOFF_MAX_CHARS;

		const today = readTurnsFromTail(path, max, parseCodex)?.text ?? "";
		expect(boundTranscriptText(today, max)).not.toContain(
			"ORIGINAL-GOAL-MARKER",
		);

		const text = readTurnsWithOpeningRequest(path, max, parseCodex) ?? "";
		expect(
			text.startsWith("User: ORIGINAL-GOAL-MARKER fix the build\n\n"),
		).toBe(true);
		expect(occurrences(text, OMITTED_MIDDLE_NOTICE)).toBe(1);
		expect(text.endsWith(`Assistant: step 1999 ${"x".repeat(40)}`)).toBe(true);
		expect(text.length).toBeLessThanOrEqual(max);
		expect(boundTranscriptText(text, max)).toBe(text);
	});

	test("keeps it when the tail read stops before the file's start", () => {
		const path = seedSession(longCodexSession("ORIGINAL-GOAL-MARKER", 60_000));
		expect(
			readTurnsFromTail(path, 36_000, parseCodex)?.startByte,
		).toBeGreaterThan(0);

		const text = readTurnsWithOpeningRequest(path, 36_000, parseCodex) ?? "";
		expect(text.startsWith("User: ORIGINAL-GOAL-MARKER\n\n")).toBe(true);
		expect(occurrences(text, OMITTED_MIDDLE_NOTICE)).toBe(1);
		expect(text.length).toBeLessThanOrEqual(36_000);
	});

	test("leaves a session that fits the budget untouched", () => {
		const path = seedSession(longCodexSession("short task", 3));
		const text = readTurnsWithOpeningRequest(path, 36_000, parseCodex);
		expect(text).toBe(
			readTurnsFromTail(path, 36_000, parseCodex)?.text ?? null,
		);
		expect(text).not.toContain(OMITTED_MIDDLE_NOTICE);
	});

	test("keeps a repeated short request at the start, not just later on", () => {
		const lines = longCodexSession("continue");
		lines.push(codexMessage("user", "continue"));
		const text =
			readTurnsWithOpeningRequest(seedSession(lines), 36_000, parseCodex) ?? "";
		expect(text.startsWith("User: continue\n\n")).toBe(true);
		expect(text.endsWith("User: continue")).toBe(true);
	});

	test("cuts an oversized opening request from its end", () => {
		const request = `GOAL-START ${"p".repeat(50_000)} GOAL-END`;
		const text =
			readTurnsWithOpeningRequest(
				seedSession(longCodexSession(request)),
				36_000,
				parseCodex,
			) ?? "";
		const head = text.slice(0, text.indexOf(OMITTED_MIDDLE_NOTICE));
		expect(head.startsWith("User: GOAL-START")).toBe(true);
		expect(head).not.toContain("GOAL-END");
		expect(head).toContain("[rest of the first request omitted]");
		expect(head.length).toBeLessThanOrEqual(6_002);
		expect(text.length).toBeLessThanOrEqual(36_000);
	});

	test("does not duplicate an oversized opening request into the tail", () => {
		const request = `GOAL-START ${"p".repeat(20_000)} GOAL-END`;
		const reply = `REPLY-START ${"r".repeat(18_000)} REPLY-END`;
		const path = seedSession([
			codexMessage("user", request),
			codexMessage("assistant", reply),
		]);

		const text = readTurnsWithOpeningRequest(path, 36_000, parseCodex) ?? "";
		expect(text.startsWith("User: GOAL-START")).toBe(true);
		expect(text).toContain("[rest of the first request omitted]");
		expect(text).not.toContain("GOAL-END");
		expect(text).not.toContain(OMITTED_MIDDLE_NOTICE);
		expect(text).toContain("Assistant: REPLY-START");
		expect(text.endsWith("REPLY-END")).toBe(true);
		expect(text.length).toBeLessThanOrEqual(36_000);
		expect(boundTranscriptText(text, 36_000)).toBe(text);
	});

	test("caps a single oversized user turn from its start", () => {
		const request = `ONLY-START ${"p".repeat(50_000)} ONLY-END`;
		const path = seedSession([codexMessage("user", request)]);

		const text = readTurnsWithOpeningRequest(path, 36_000, parseCodex) ?? "";
		expect(text.startsWith("User: ONLY-START")).toBe(true);
		expect(text).toContain("[rest of the first request omitted]");
		expect(text).not.toContain("ONLY-END");
		expect(text).not.toContain(OMITTED_MIDDLE_NOTICE);
		expect(text.length).toBeLessThanOrEqual(36_000);
	});

	test("finds the opening request behind a line larger than 1 MB", () => {
		const hugeMeta = JSON.stringify({
			type: "session_meta",
			payload: { instructions: "m".repeat(1_500_000) },
		});
		const path = seedSession([
			hugeMeta,
			...longCodexSession("BEHIND-HUGE-META"),
		]);

		const text = readTurnsWithOpeningRequest(path, 36_000, parseCodex) ?? "";
		expect(text.startsWith("User: BEHIND-HUGE-META\n\n")).toBe(true);
		expect(occurrences(text, OMITTED_MIDDLE_NOTICE)).toBe(1);
		expect(text.length).toBeLessThanOrEqual(36_000);
	});

	test("survives short reads while scanning the file head", () => {
		const path = seedSession(longCodexSession("SHORT-READ-GOAL"));
		const realRead = fs.readSync;
		let calls = 0;
		const read = spyOn(fs, "readSync").mockImplementation(((
			fd: number,
			buffer: NodeJS.ArrayBufferView,
			offset: number,
			length: number,
			position: number | null,
		) => {
			if (++calls > 1) {
				return realRead(fd, buffer, offset, Math.min(length, 128), position);
			}
			return realRead(fd, buffer, offset, length, position);
		}) as typeof fs.readSync);
		try {
			const text = readTurnsWithOpeningRequest(path, 36_000, parseCodex) ?? "";
			expect(text.startsWith("User: SHORT-READ-GOAL\n\n")).toBe(true);
			expect(text.length).toBeLessThanOrEqual(36_000);
		} finally {
			read.mockRestore();
		}
	});

	test("keeps the opening request of a long Claude session", () => {
		const path = seedSession([
			JSON.stringify({ type: "mode", mode: "normal" }),
			claudeMessage("user", "CLAUDE-ORIGINAL-GOAL fix the auth race"),
			...Array.from({ length: 2_000 }, (_, i) =>
				claudeMessage("assistant", `step ${i} ${"x".repeat(40)}`),
			),
		]);

		const text = readTurnsWithOpeningRequest(path, 36_000, parseClaude) ?? "";
		expect(
			text.startsWith("User: CLAUDE-ORIGINAL-GOAL fix the auth race\n\n"),
		).toBe(true);
		expect(occurrences(text, OMITTED_MIDDLE_NOTICE)).toBe(1);
		expect(text.endsWith(`Assistant: step 1999 ${"x".repeat(40)}`)).toBe(true);
		expect(text.length).toBeLessThanOrEqual(36_000);
		expect(boundTranscriptText(text, 36_000)).toBe(text);
	});

	test("keeps the gap notice when the remaining tail barely exceeds inner budget", () => {
		const path = seedSession([
			codexMessage("user", "GOAL"),
			codexMessage("assistant", "line1\nline2\nline3\nline4\nline5\nline6"),
		]);
		// Total length is 56 chars; with max=55, head="User: GOAL" (10) + "\n\n" (2),
		// tailBudget=43, afterOpening is 44 chars (>43) and innerBudget=15.
		// Wait: headBudget = floor(55 * 0.2) = 11 <= OPENING_REQUEST_CUT.length,
		// so test with max=200 where headBudget=40 and tailBudget=188.
		const tailLines = Array.from(
			{ length: 12 },
			(_, i) => `line-${i}-xxxxxxxx`,
		).join("\n");
		const exactPath = seedSession([
			codexMessage("user", "GOAL"),
			codexMessage("assistant", tailLines),
		]);
		// afterOpening is ~212 chars > tailBudget (~188) and innerBudget (~160).
		const text = readTurnsWithOpeningRequest(exactPath, 200, parseCodex) ?? "";
		expect(text.startsWith("User: GOAL\n\n")).toBe(true);
		expect(occurrences(text, OMITTED_MIDDLE_NOTICE)).toBe(1);
		expect(text.length).toBeLessThanOrEqual(200);
		expect(boundTranscriptText(text, 200)).toBe(text);
		expect(readTurnsWithOpeningRequest(path, 55, parseCodex)).not.toBeNull();
	});

	test("falls back to the tail when the head holds no user turn", () => {
		const path = seedSession(longCodexSession("ignored").slice(1));
		expect(readTurnsWithOpeningRequest(path, 36_000, parseCodex)).toBe(
			readTurnsFromTail(path, 36_000, parseCodex)?.text ?? null,
		);
	});

	test("stays within a small budget", () => {
		const path = seedSession(longCodexSession("ORIGINAL-GOAL-MARKER"));
		for (const max of [200, 1_000]) {
			const text = readTurnsWithOpeningRequest(path, max, parseCodex) ?? "";
			expect(text.length).toBeLessThanOrEqual(max);
			expect(boundTranscriptText(text, max)).toBe(text);
		}
		for (const max of [0, 10, 50]) {
			const text = readTurnsWithOpeningRequest(path, max, parseCodex) ?? "";
			expect(boundTranscriptText(text, max).length).toBeLessThanOrEqual(max);
		}
		const text = readTurnsWithOpeningRequest(path, 1_000, parseCodex) ?? "";
		expect(text.startsWith("User: ORIGINAL-GOAL-MARKER\n\n")).toBe(true);
	});

	test("returns null for a missing file", () => {
		expect(
			readTurnsWithOpeningRequest(
				"/nonexistent/rollout.jsonl",
				36_000,
				parseCodex,
			),
		).toBeNull();
	});
});
