import { describe, expect, test } from "bun:test";
import { AGENT_DEFAULT_OPTION_ID } from "@superset/shared/agent-models";
import { launchConfigOptions, launchOptionValue } from "./launchConfigOptions";

const labels = {
	model: "Model",
	defaultModel: "Default",
	effort: "Effort",
	defaultEffort: "Default effort",
	traits: { fast: "Fast", thinking: "Thinking" },
	on: "On",
	off: "Off",
};

describe("launchConfigOptions", () => {
	test("maps the catalog onto the picker's categories with a default first", () => {
		const options = launchConfigOptions({
			modelSupport: {
				presetId: "claude",
				modelFlag: "--model",
				models: [{ id: "opus", label: "Opus", group: "Latest" }],
			},
			selectedModel: "opus",
			efforts: [
				{ id: "low", label: "Low" },
				{ id: "high", label: "High" },
			],
			selectedEffort: null,
			labels,
		});
		expect(options.map((option) => option.category)).toEqual([
			"model",
			"thought_level",
		]);
		expect(options[0]?.currentValue).toBe("opus");
		expect(options[0]?.options.map((entry) => entry.id)).toEqual([
			AGENT_DEFAULT_OPTION_ID,
			"opus",
		]);
		expect(options[1]?.currentValue).toBe(AGENT_DEFAULT_OPTION_ID);
	});

	test("a remembered pick the catalog no longer offers shows as the default", () => {
		const [effort] = launchConfigOptions({
			modelSupport: undefined,
			selectedModel: null,
			efforts: [{ id: "low", label: "Low" }],
			selectedEffort: "xhigh",
			labels,
		});
		expect(effort?.currentValue).toBe(AGENT_DEFAULT_OPTION_ID);
	});

	test("the default effort says what the runtime resolves it to", () => {
		const [effort] = launchConfigOptions({
			modelSupport: undefined,
			selectedModel: null,
			efforts: [{ id: "low", label: "Low" }],
			selectedEffort: null,
			defaultEffortLabel: "High",
			labels,
		});
		expect(effort?.options[0]).toEqual({
			id: AGENT_DEFAULT_OPTION_ID,
			label: "Default effort",
			description: "High",
		});
	});

	test("omits what the agent has no catalog for", () => {
		expect(
			launchConfigOptions({
				modelSupport: undefined,
				selectedModel: null,
				efforts: [],
				selectedEffort: null,
				labels,
			}),
		).toEqual([]);
	});

	test("the default option reads back as null", () => {
		expect(launchOptionValue(AGENT_DEFAULT_OPTION_ID)).toBeNull();
		expect(launchOptionValue("opus")).toBe("opus");
	});

	test("variant siblings show as one model with a toggle per trait they differ in", () => {
		const variant = (fast: boolean) => ({
			base: "opus",
			label: "Opus",
			fast,
			thinking: false,
		});
		const options = launchConfigOptions({
			modelSupport: {
				presetId: "cursor-agent",
				modelFlag: "--model",
				models: [
					{ id: "opus", label: "Opus", variant: variant(false) },
					{ id: "opus-fast", label: "Opus Fast", variant: variant(true) },
				],
			},
			selectedModel: "opus-fast",
			efforts: [],
			selectedEffort: null,
			labels,
		});
		expect(
			options.map(({ id, currentValue, options }) => ({
				id,
				currentValue,
				ids: options.map((entry) => entry.id),
			})),
		).toEqual([
			{
				id: "model",
				currentValue: "opus",
				ids: [AGENT_DEFAULT_OPTION_ID, "opus"],
			},
			{ id: "fast", currentValue: "on", ids: ["on", "off"] },
		]);
	});
});
