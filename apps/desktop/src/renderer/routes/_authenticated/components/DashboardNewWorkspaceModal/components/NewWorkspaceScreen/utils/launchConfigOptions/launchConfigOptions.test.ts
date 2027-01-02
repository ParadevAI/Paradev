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
	test.each([
		["grok-5-beta", "Grok 5 Beta", "medium"],
		["grok-4.7", "Grok 4.7", "xhigh"],
		["grok-4.6", "Grok 4.6", "xhigh"],
		["grok-4.5", "Grok 4.5", "medium"],
	])("the %s picker and launch use the same model and effort", (id, label, level) => {
		const selection = resolveLaunchSelection({
			presetId: "grok",
			saved: { model: id, effort: level },
		});
		const [model, effort] = launchConfigOptions(selection, labels);
		expect(model?.options).toContainEqual({ id, label });
		expect(model?.currentValue).toBe(id);
		expect(selection.launchModel).toBe(id);
		expect(effort?.currentValue).toBe(level);
		expect(selection.launchEffort).toBe(level);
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
