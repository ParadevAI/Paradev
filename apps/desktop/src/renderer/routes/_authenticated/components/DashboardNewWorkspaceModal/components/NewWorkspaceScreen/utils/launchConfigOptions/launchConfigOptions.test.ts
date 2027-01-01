import { describe, expect, test } from "bun:test";
import { resolveLaunchSelection } from "@superset/shared/agent-models";
import { launchConfigOptions } from "./launchConfigOptions";

const labels = {
	model: "Model",
	effort: "Effort",
	traits: { fast: "Fast", thinking: "Thinking" },
	on: "On",
	off: "Off",
};

describe("launchConfigOptions", () => {
	test("the Grok 5 Beta picker and launch use the same model and effort", () => {
		const selection = resolveLaunchSelection({
			presetId: "grok",
			saved: { model: "grok-5-beta", effort: "medium" },
		});
		const [model, effort] = launchConfigOptions(selection, labels);
		expect(model?.options).toContainEqual({
			id: "grok-5-beta",
			label: "Grok 5 Beta",
		});
		expect(model?.currentValue).toBe("grok-5-beta");
		expect(selection.launchModel).toBe("grok-5-beta");
		expect(effort?.currentValue).toBe("medium");
		expect(selection.launchEffort).toBe("medium");
	});

	test("maps the selection onto the picker's categories, with no default entry", () => {
		const opus = { id: "opus", label: "Opus" };
		const high = { id: "high", label: "High" };
		const options = launchConfigOptions(
			{
				models: [opus, { id: "sonnet", label: "Sonnet" }],
				model: opus,
				efforts: [{ id: "low", label: "Low" }, high],
				effort: high,
			},
			labels,
		);
		expect(
			options.map(({ category, currentValue, options }) => ({
				category,
				currentValue,
				ids: options.map((entry) => entry.id),
			})),
		).toEqual([
			{ category: "model", currentValue: "opus", ids: ["opus", "sonnet"] },
			{ category: "thought_level", currentValue: "high", ids: ["low", "high"] },
		]);
	});

	test("omits what the agent offers nothing for", () => {
		expect(
			launchConfigOptions(
				{ models: undefined, model: null, efforts: [], effort: null },
				labels,
			),
		).toEqual([]);
	});

	test("variant siblings show as one model with a toggle per trait they differ in", () => {
		const variant = (fast: boolean) => ({
			base: "opus",
			label: "Opus",
			fast,
			thinking: false,
		});
		const fast = {
			id: "opus-fast",
			label: "Opus Fast",
			variant: variant(true),
		};
		const options = launchConfigOptions(
			{
				models: [{ id: "opus", label: "Opus", variant: variant(false) }, fast],
				model: fast,
				efforts: [],
				effort: null,
			},
			labels,
		);
		expect(
			options.map(({ id, currentValue, options }) => ({
				id,
				currentValue,
				ids: options.map((entry) => entry.id),
			})),
		).toEqual([
			{ id: "model", currentValue: "opus", ids: ["opus"] },
			{ id: "fast", currentValue: "on", ids: ["on", "off"] },
		]);
	});
});
