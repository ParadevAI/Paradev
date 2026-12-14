import { describe, expect, test } from "bun:test";
import { defaultModelEfforts } from "./defaultModelEfforts";

const catalog = {
	defaultModel: { id: "anthropic/claude-opus-4-6", label: "Claude Opus 4.6" },
	defaultEfforts: [
		{ id: "low", label: "Low" },
		{ id: "high", label: "High" },
		{ id: "default", label: "Default" },
	],
};
const opencode = {
	presetId: "opencode",
	surface: "chat" as const,
	catalog,
	launchModel: null,
};

describe("defaultModelEfforts", () => {
	test("offers the default model's levels without the agent's own default", () => {
		const expected = [
			{ id: "low", label: "Low" },
			{ id: "high", label: "High" },
		];
		expect(defaultModelEfforts(opencode)).toEqual(expected);
		expect(
			defaultModelEfforts({
				...opencode,
				launchModel: "anthropic/claude-opus-4-6",
			}),
		).toEqual(expected);
	});

	test("offers nothing for another model, whose levels are unknown", () => {
		expect(
			defaultModelEfforts({ ...opencode, launchModel: "google/gemini-2.5" }),
		).toBeUndefined();
	});

	test("offers nothing on the terminal surface, which takes no effort", () => {
		expect(
			defaultModelEfforts({ ...opencode, surface: "terminal" }),
		).toBeUndefined();
	});

	test("leaves agents with a bundled effort ladder alone", () => {
		expect(
			defaultModelEfforts({ ...opencode, presetId: "claude" }),
		).toBeUndefined();
	});

	test("offers nothing when the default model reports no levels", () => {
		expect(
			defaultModelEfforts({
				...opencode,
				catalog: {
					...catalog,
					defaultEfforts: [{ id: "default", label: "Default" }],
				},
			}),
		).toBeUndefined();
	});
});
