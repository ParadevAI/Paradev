import { expect, test } from "bun:test";
import { fromConfigOptions, withoutDefaultAlias } from "./catalog";

test("a runtime's own default alias is not listed as a model", () => {
	expect(
		withoutDefaultAlias([
			{ id: "default", label: "Default (recommended)" },
			{ id: "opus", label: "Opus" },
		]),
	).toEqual([{ id: "opus", label: "Opus" }]);
});

test("fromConfigOptions preserves ACP thought_level efforts on defaultEfforts and active model", () => {
	const discovered = fromConfigOptions([
		{
			id: "model",
			label: "Model",
			category: "model",
			currentValue: "opencode/gpt-5",
			options: [
				{ id: "opencode/gpt-5", label: "GPT-5" },
				{ id: "opencode/sonnet", label: "Sonnet" },
			],
		},
		{
			id: "thought_level",
			label: "Thinking",
			category: "thought_level",
			currentValue: "medium",
			options: [
				{ id: "low", label: "Low" },
				{ id: "medium", label: "Medium" },
				{ id: "high", label: "High" },
			],
		},
	]);

	expect(discovered.defaultModel).toEqual({
		id: "opencode/gpt-5",
		label: "GPT-5",
	});
	expect(discovered.defaultEffort).toEqual({ id: "medium", label: "Medium" });
	expect(discovered.defaultEfforts).toEqual([
		{ id: "low", label: "Low" },
		{ id: "medium", label: "Medium" },
		{ id: "high", label: "High" },
	]);
	expect(discovered.models[0]?.efforts).toEqual(discovered.defaultEfforts);
	expect(discovered.models[1]?.efforts).toBeUndefined();
});

test("fromConfigOptions omits defaultEfforts when thought_level is absent or empty", () => {
	const discovered = fromConfigOptions([
		{
			id: "model",
			label: "Model",
			category: "model",
			currentValue: "opus",
			options: [{ id: "opus", label: "Opus" }],
		},
	]);

	expect(discovered.defaultEffort).toBeUndefined();
	expect(discovered.defaultEfforts).toBeUndefined();
	expect(discovered.models[0]?.efforts).toBeUndefined();
});
