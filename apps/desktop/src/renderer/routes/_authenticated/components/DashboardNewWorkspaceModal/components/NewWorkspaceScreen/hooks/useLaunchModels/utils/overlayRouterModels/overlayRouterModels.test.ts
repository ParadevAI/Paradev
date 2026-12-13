import { expect, test } from "bun:test";
import type { AgentModelCatalog } from "@superset/shared/agent-models";
import { overlayRouterModels } from "./overlayRouterModels";

const machine: AgentModelCatalog = {
	availability: "reported",
	models: [
		{ id: "opus", label: "Opus 5.5", efforts: [{ id: "high", label: "High" }] },
		{ id: "claude-fable-5-1", label: "Fable 5.1" },
	],
	defaultModel: { id: "opus", label: "Opus 5.5" },
};

test("the router's releases replace the machine's list and keep its effort levels", () => {
	const catalog = overlayRouterModels("claude", machine, [
		{ id: "claude-opus-5-5", label: "Opus 5.5" },
		{ id: "claude-fable-5-1", label: "Fable 5.1" },
	]);

	expect(catalog.models).toEqual([
		{
			id: "claude-opus-5-5",
			label: "Opus 5.5",
			efforts: [{ id: "high", label: "High" }],
		},
		{ id: "claude-fable-5-1", label: "Fable 5.1" },
	]);
	expect(catalog.defaultModel).toEqual(machine.defaultModel);
});

test("the machine's list stays when the router has no list or the agent is not routed", () => {
	expect(overlayRouterModels("claude", machine, undefined)).toBe(machine);
	expect(overlayRouterModels("claude", machine, [])).toBe(machine);
	expect(
		overlayRouterModels("codex", machine, [{ id: "gpt-9", label: "GPT-9" }]),
	).toBe(machine);
});
