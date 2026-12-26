import { expect, test } from "bun:test";
import { fromConfigOptions, withPinnedReleases } from "./catalog";

const model = (currentValue: string) => ({
	id: "model",
	label: "Model",
	category: "model" as const,
	currentValue,
	options: [
		{ id: "sonnet", label: "Sonnet" },
		{ id: "opus", label: "Opus" },
	],
});

test("the agent's default model is its current one only when that is a listed model", () => {
	expect(fromConfigOptions([model("sonnet")]).defaultModel).toEqual({
		id: "sonnet",
		label: "Sonnet",
	});
	expect(fromConfigOptions([model("default")]).defaultModel).toBeUndefined();
});

test("Antigravity advertises effort per model even before the user selects one", () => {
	const { models } = fromConfigOptions([model("opus")], {
		presetId: "agy",
		availableModels: [
			{ modelId: "sonnet-high", name: "Sonnet (High)" },
			{ modelId: "sonnet-low", name: "Sonnet (Low)" },
			{ modelId: "opus", name: "Opus" },
			{ modelId: "unlisted-xhigh", name: "Unlisted (XHigh)" },
		],
	});
	expect(models).toEqual([
		{
			id: "sonnet",
			label: "Sonnet",
			efforts: [
				{ id: "low", label: "Low" },
				{ id: "high", label: "High" },
			],
		},
		{ id: "opus", label: "Opus" },
	]);
});

test("a Claude chat offers the pinned releases Claude Code does not report, each once", () => {
	const reported = [
		{ id: "opus", label: "Opus 5.6" },
		{ id: "sonnet", label: "Sonnet 5.6" },
	];
	const models = withPinnedReleases("claude", reported);
	const labels = models.map(({ label }) => label);
	expect(models.slice(0, 2)).toEqual(reported);
	expect(labels).toContain("Opus 5.5");
	expect(labels).toContain("Sonnet 5.5");
	expect(new Set(labels).size).toBe(labels.length);
});

test("a chat offers only the reported models when its agent refuses the others", () => {
	const reported = [{ id: "gpt-6-sol", label: "GPT-6 Sol" }];
	expect(withPinnedReleases("codex", reported)).toEqual(reported);
});

test("independently selectable models are not effort levels", () => {
	const option = model("sonnet");
	option.options.push({ id: "sonnet-high", label: "Sonnet High" });
	expect(
		fromConfigOptions([option], {
			presetId: "copilot",
			availableModels: [{ modelId: "sonnet-high", name: "Sonnet High" }],
		}).models,
	).toEqual(option.options);
});
