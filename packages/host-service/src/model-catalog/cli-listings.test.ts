import { expect, test } from "bun:test";
import { parseAgyModels, parseCursorModels } from "./cli-listings";

test("Cursor level ids fold into one model per family, each level its own launch id", () => {
	expect(
		parseCursorModels(
			[
				"Available models",
				"",
				"auto - Auto (default)",
				"gpt-5.3-codex-low - Codex 5.3 Low",
				"gpt-5.3-codex - Codex 5.3 (current)",
				"gpt-5.3-codex-xhigh - Codex 5.3 Extra High",
				"gpt-5.3-codex-low-fast - Codex 5.3 Low Fast",
				"gpt-5.3-codex-fast - Codex 5.3 Fast",
				"gpt-5.5-medium - GPT-5.5 1M",
				"gpt-5.5-extra-high - GPT-5.5 1M Extra High",
				"gemini-4-neon-high - Gemini 4 Neon  High",
				"gemini-4-neon-low - Gemini 4 Neon  Low",
			].join("\n"),
		),
	).toEqual([
		{ id: "auto", label: "Auto" },
		{
			id: "gpt-5.3-codex",
			label: "Codex 5.3",
			efforts: [
				{ id: "low", label: "Low", model: "gpt-5.3-codex-low" },
				{ id: "medium", label: "Medium", model: "gpt-5.3-codex" },
				{ id: "xhigh", label: "xHigh", model: "gpt-5.3-codex-xhigh" },
			],
			variant: {
				base: "gpt-5.3-codex",
				label: "Codex 5.3",
				fast: false,
				thinking: false,
			},
		},
		{
			id: "gpt-5.3-codex-fast",
			label: "Codex 5.3 Fast",
			efforts: [{ id: "low", label: "Low", model: "gpt-5.3-codex-low-fast" }],
			variant: {
				base: "gpt-5.3-codex",
				label: "Codex 5.3",
				fast: true,
				thinking: false,
			},
		},
		{
			id: "gpt-5.5-medium",
			label: "GPT-5.5 1M",
			efforts: [
				{ id: "medium", label: "Medium", model: "gpt-5.5-medium" },
				{ id: "xhigh", label: "xHigh", model: "gpt-5.5-extra-high" },
			],
		},
		{
			id: "gemini-4-neon-high",
			label: "Gemini 4 Neon",
			efforts: [
				{ id: "low", label: "Low", model: "gemini-4-neon-low" },
				{ id: "high", label: "High", model: "gemini-4-neon-high" },
			],
		},
	]);
});

test("Cursor ids with a suffix after the level fold into one family", () => {
	expect(
		parseCursorModels(
			[
				"claude-4.6-opus-high-thinking - Claude Opus 4.6 1M Thinking",
				"claude-4.6-opus-max-thinking - Claude Opus 4.6 1M Max Thinking",
			].join("\n"),
		),
	).toEqual([
		{
			id: "claude-4.6-opus-high-thinking",
			label: "Claude Opus 4.6 1M Thinking",
			efforts: [
				{ id: "high", label: "High", model: "claude-4.6-opus-high-thinking" },
				{ id: "max", label: "Max", model: "claude-4.6-opus-max-thinking" },
			],
		},
	]);
});

test("Cursor fast and thinking ids become variants of one base, wherever thinking sits", () => {
	const models = parseCursorModels(
		[
			"claude-opus-5-5-1m-low - Claude Opus 5.5 1M Low",
			"claude-opus-5-5-1m-low-fast - Claude Opus 5.5 1M Low Fast",
			"claude-opus-5-5-1m - Claude Opus 5.5 1M",
			"claude-opus-5-5-1m-fast - Claude Opus 5.5 1M Fast",
			"claude-opus-5-5-1m-high-thinking - Claude Opus 5.5 1M High Thinking",
			"claude-fable-5-1-high - Claude Fable 5.1 High",
			"claude-fable-5-1-thinking-high - Claude Fable 5.1 Thinking High",
			"claude-fable-5-1-thinking-max - Claude Fable 5.1 Thinking Max",
			"composer-2.5-fast - Composer 2.5 Fast",
		].join("\n"),
	);
	expect(
		models.map(({ id, label, variant, efforts }) => ({
			id,
			label,
			variant,
			levels: efforts?.map((effort) => effort.model),
		})),
	).toEqual([
		{
			id: "claude-opus-5-5-1m",
			label: "Claude Opus 5.5 1M",
			variant: {
				base: "claude-opus-5-5-1m",
				label: "Claude Opus 5.5 1M",
				fast: false,
				thinking: false,
			},
			levels: ["claude-opus-5-5-1m-low"],
		},
		{
			id: "claude-opus-5-5-1m-fast",
			label: "Claude Opus 5.5 1M Fast",
			variant: {
				base: "claude-opus-5-5-1m",
				label: "Claude Opus 5.5 1M",
				fast: true,
				thinking: false,
			},
			levels: ["claude-opus-5-5-1m-low-fast"],
		},
		{
			id: "claude-opus-5-5-1m-high-thinking",
			label: "Claude Opus 5.5 1M Thinking",
			variant: {
				base: "claude-opus-5-5-1m",
				label: "Claude Opus 5.5 1M",
				fast: false,
				thinking: true,
			},
			levels: ["claude-opus-5-5-1m-high-thinking"],
		},
		{
			id: "claude-fable-5-1-high",
			label: "Claude Fable 5.1",
			variant: {
				base: "claude-fable-5-1",
				label: "Claude Fable 5.1",
				fast: false,
				thinking: false,
			},
			levels: ["claude-fable-5-1-high"],
		},
		{
			id: "claude-fable-5-1-thinking-high",
			label: "Claude Fable 5.1 Thinking",
			variant: {
				base: "claude-fable-5-1",
				label: "Claude Fable 5.1",
				fast: false,
				thinking: true,
			},
			levels: [
				"claude-fable-5-1-thinking-high",
				"claude-fable-5-1-thinking-max",
			],
		},
		{
			id: "composer-2.5-fast",
			label: "Composer 2.5 Fast",
			variant: undefined,
			levels: undefined,
		},
	]);
});

test("a trait every sibling has stays in the name, and levelless -fast models stay apart", () => {
	const models = parseCursorModels(
		[
			"claude-4-sonnet-thinking-high - Claude 4 Sonnet Thinking High",
			"claude-4-sonnet-thinking-high-fast - Claude 4 Sonnet Thinking High Fast",
			"grok-4 - Grok 4",
			"grok-4-fast - Grok 4 Fast",
		].join("\n"),
	);
	expect(
		models.map(({ id, label, variant }) => ({
			id,
			label,
			variant: variant?.label,
		})),
	).toEqual([
		{
			id: "claude-4-sonnet-thinking-high",
			label: "Claude 4 Sonnet Thinking",
			variant: "Claude 4 Sonnet Thinking",
		},
		{
			id: "claude-4-sonnet-thinking-high-fast",
			label: "Claude 4 Sonnet Thinking Fast",
			variant: "Claude 4 Sonnet Thinking",
		},
		{ id: "grok-4", label: "Grok 4", variant: undefined },
		{ id: "grok-4-fast", label: "Grok 4 Fast", variant: undefined },
	]);
});

test("Antigravity level ids fold into the family ids a launch takes, with their levels", () => {
	expect(
		parseAgyModels(
			[
				"Fetching available models...",
				"gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)",
				"gemini-4-hydrogen-xhigh\tGemini 4 Hydrogen (XHigh)",
				"gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)",
				"claude-sonnet-4-6\tClaude Sonnet 4.6 (Thinking)",
				"gpt-oss-120b-medium\tGPT-OSS 120B (Medium)",
			].join("\n"),
		),
	).toEqual([
		{
			id: "gemini-4-hydrogen",
			label: "Gemini 4 Hydrogen",
			efforts: [
				{ id: "low", label: "Low" },
				{ id: "high", label: "High" },
				{ id: "xhigh", label: "xHigh" },
			],
		},
		{ id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
		{
			id: "gpt-oss-120b",
			label: "GPT-OSS 120B",
			efforts: [{ id: "medium", label: "Medium" }],
		},
	]);
});
