import { describe, expect, test } from "bun:test";
import { MAX_PROMPT_CHARS } from "@superset/agent-harness/session";
import { fitPrompt } from "./tasks";

describe("fitPrompt", () => {
	test("a prompt that fits is unchanged", () => {
		const text = "x".repeat(MAX_PROMPT_CHARS);

		expect(fitPrompt(text)).toBe(text);
	});

	test("a task brief with a long description is cut to fit, with a note", () => {
		const brief = `Task T-1: Title\n\nDo it.\n\nThe task's description:\n${"d".repeat(155_000)}`;

		const fitted = fitPrompt(brief);

		expect(fitted.length).toBe(MAX_PROMPT_CHARS);
		expect(fitted.startsWith("Task T-1: Title\n\nDo it.")).toBe(true);
		expect(
			fitted.endsWith("[Cut here: the rest does not fit in one prompt.]"),
		).toBe(true);
	});
});
