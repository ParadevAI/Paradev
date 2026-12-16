import { expect, test } from "bun:test";
import { AGENT_DEFAULT_OPTION_ID } from "@superset/shared/agent-models";
import { modelRows } from "./modelRows";

const agent = {
	presetId: "claude-work",
	label: "Claude (work)",
	models: [{ id: "opus", label: "Opus" }],
	defaultModelLabel: "Opus 5",
};

const selected = {
	presetId: "claude-work",
	currentPresetId: "claude-work",
	defaultOptionId: AGENT_DEFAULT_OPTION_ID,
	defaultLabel: "Default",
	model: {
		id: "model",
		label: "Model",
		category: "model",
		currentValue: AGENT_DEFAULT_OPTION_ID,
		options: [
			{ id: AGENT_DEFAULT_OPTION_ID, label: "Default" },
			{ id: "opus", label: "Opus" },
		],
	},
};

test("the selected agent's Default row is the same row a favorite stores", () => {
	const rows = modelRows({ ...selected, agent });
	expect(rows.map((row) => row.id)).toEqual([AGENT_DEFAULT_OPTION_ID, "opus"]);
	expect(rows[0]?.label).toBe("Default");
	// Picking the default row sends no model id.
	expect(rows[0]?.value).toBe(AGENT_DEFAULT_OPTION_ID);
	expect(rows[1]?.value).toBe("opus");
});

test("a runtime that spells Default `default` folds into the same row", () => {
	const rows = modelRows({
		...selected,
		agent,
		model: {
			...selected.model,
			currentValue: "default",
			options: [
				{ id: "default", label: "Default (recommended)" },
				{ id: "opus", label: "Opus" },
			],
		},
	});
	expect(rows.map((row) => row.id)).toEqual([AGENT_DEFAULT_OPTION_ID, "opus"]);
	expect(rows[0]?.value).toBe("default");
});

test("an unselected agent's Default row is favoritable too", () => {
	const rows = modelRows({
		...selected,
		agent: { ...agent, presetId: "codex", models: [] },
		presetId: "codex",
	});
	expect(rows.map((row) => row.id)).toEqual([AGENT_DEFAULT_OPTION_ID]);
	expect(rows[0]?.value).toBeUndefined();
	expect(rows[0]?.hint).toBe("Opus 5");
});

test("an unselected agent keeps one row per base model", () => {
	const rows = modelRows({
		...selected,
		presetId: "codex",
		agent: {
			...agent,
			presetId: "codex",
			models: [
				{
					id: "gpt-plain",
					label: "GPT",
					variant: { base: "gpt", label: "GPT", fast: false, thinking: false },
				},
				{
					id: "gpt-fast",
					label: "GPT",
					variant: { base: "gpt", label: "GPT", fast: true, thinking: false },
				},
			],
		},
	});
	expect(rows.map((row) => row.id)).toEqual([
		AGENT_DEFAULT_OPTION_ID,
		"gpt-plain",
	]);
});

test("a list that offers both default ids shows one Default row", () => {
	const rows = modelRows({
		...selected,
		agent,
		model: {
			...selected.model,
			options: [
				{ id: AGENT_DEFAULT_OPTION_ID, label: "Default" },
				{ id: "default", label: "Default (recommended)" },
				{ id: "opus", label: "Opus" },
			],
		},
	});
	expect(rows.map((row) => row.id)).toEqual([AGENT_DEFAULT_OPTION_ID, "opus"]);
});

test("the current agent's Default row stays selected without a model control", () => {
	const rows = modelRows({ ...selected, agent, model: undefined });
	expect(rows.map((row) => row.id)).toEqual([AGENT_DEFAULT_OPTION_ID]);
	expect(rows[0]?.selected).toBe(true);
});

test("a runtime with no default option keeps a Default row for favorites only", () => {
	const concreteOnly = {
		...selected,
		agent,
		model: {
			...selected.model,
			currentValue: "opus",
			options: [
				{ id: "opus", label: "Opus" },
				{ id: "sonnet", label: "Sonnet" },
			],
		},
	};
	expect(modelRows(concreteOnly).map((row) => row.id)).toEqual([
		"opus",
		"sonnet",
	]);
	const rows = modelRows({ ...concreteOnly, keepDefault: true });
	expect(rows.map((row) => row.id)).toEqual([
		AGENT_DEFAULT_OPTION_ID,
		"opus",
		"sonnet",
	]);
	expect(rows[0]?.value).toBeUndefined();
});

test("merging Default aliases keeps the one the runtime has selected", () => {
	const options = [
		{ id: AGENT_DEFAULT_OPTION_ID, label: "Default" },
		{ id: "default", label: "Default (recommended)" },
		{ id: "opus", label: "Opus" },
	];
	const rowsFor = (currentValue: string) =>
		modelRows({
			...selected,
			agent,
			model: { ...selected.model, currentValue, options },
		});
	expect(rowsFor("default").map((row) => row.value)).toEqual([
		"default",
		"opus",
	]);
	expect(rowsFor("opus").map((row) => row.value)).toEqual([
		AGENT_DEFAULT_OPTION_ID,
		"opus",
	]);
});
