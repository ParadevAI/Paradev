import { expect, test } from "bun:test";
import {
	parseAgyModels,
	parseCursorModels,
	withoutDefaultAlias,
} from "./catalog";

test("Cursor model listings preserve effort-specific IDs", () => {
	expect(
		parseCursorModels(
			"Available models\nmodel-high - Model High (default)\nauto - Auto (current, default)\n",
		),
	).toEqual([
		{ id: "model-high", label: "Model High" },
		{ id: "auto", label: "Auto" },
	]);
});

test("a runtime's own default alias is not listed as a model", () => {
	expect(
		withoutDefaultAlias([
			{ id: "default", label: "Default (recommended)" },
			{ id: "opus", label: "Opus" },
		]),
	).toEqual([{ id: "opus", label: "Opus" }]);
});

test("Antigravity level ids fold into the family ids a launch takes", () => {
	expect(
		parseAgyModels(
			[
				"gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)",
				"gemini-4-hydrogen-xhigh\tGemini 4 Hydrogen (XHigh)",
				"gemini-4-neon-low\tGemini 4 Neon (Low)",
				"claude-sonnet-4-6\tClaude Sonnet 4.6 (Thinking)",
				"gpt-oss-120b-medium\tGPT-OSS 120B (Medium)",
			].join("\n"),
		),
	).toEqual([
		{ id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen" },
		{ id: "gemini-4-neon", label: "Gemini 4 Neon" },
		{ id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
		{ id: "gpt-oss-120b", label: "GPT-OSS 120B" },
	]);
});
