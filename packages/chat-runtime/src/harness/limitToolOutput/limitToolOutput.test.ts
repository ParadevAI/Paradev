import { describe, expect, test } from "bun:test";
import {
	limitToolContent,
	limitToolOutput,
	TOOL_OUTPUT_LIMIT,
} from "./limitToolOutput";

const long = `HEAD${"x".repeat(1_000_000)}TAIL`;

describe("limitToolOutput", () => {
	test("returns a small result as it is", () => {
		const raw = { content: [{ type: "text", text: "ok" }], isError: false };
		expect(limitToolOutput(raw)).toBe(raw);
	});

	test("cuts the middle of a long text and keeps the small fields", () => {
		const raw = {
			result: {
				content: [{ type: "text", text: long }],
				structuredContent: null,
				isError: true,
				_meta: { "sh.superset/error": { source: "auth" } },
			},
			error: null,
		};
		const limited = limitToolOutput(raw) as typeof raw;
		expect(JSON.stringify(limited).length).toBeLessThan(
			TOOL_OUTPUT_LIMIT + 500,
		);
		expect(limited.result.isError).toBe(true);
		expect(limited.result._meta).toEqual(raw.result._meta);
		expect(limited.error).toBeNull();
		const text = limited.result.content[0]?.text ?? "";
		expect(text).toStartWith("HEAD");
		expect(text).toEndWith("TAIL");
		expect(text).toContain("characters cut");
	});

	test("bounds a result made of many small rows", () => {
		const rows = Array.from({ length: 50_000 }, (_, id) => ({
			id,
			name: "row",
		}));
		const limited = limitToolOutput({ structuredContent: { rows } });
		expect(JSON.stringify(limited).length).toBeLessThan(
			TOOL_OUTPUT_LIMIT + 500,
		);
		expect(JSON.stringify(limited)).toContain("items cut");
	});

	test("shares one limit between the parts of a body and leaves diffs whole", () => {
		const diff = {
			type: "diff" as const,
			path: "a",
			oldText: null,
			newText: long,
		};
		const [first, second, kept] = limitToolContent([
			{ type: "text", text: long },
			{ type: "terminal", command: "ls", output: long },
			diff,
		]);
		expect(JSON.stringify([first, second]).length).toBeLessThan(
			TOOL_OUTPUT_LIMIT + 500,
		);
		expect(second).toMatchObject({ truncated: true });
		expect(kept).toBe(diff);
	});
});
