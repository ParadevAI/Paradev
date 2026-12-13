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
		{ id: "claude-opus-6", label: "Opus 6" },
	]);

	expect(catalog.models).toEqual([
		{ id: "fable", label: "Fable", group: "Latest" },
		{
			id: "opus",
			label: "Opus",
			group: "Latest",
			efforts: [{ id: "high", label: "High" }],
		},
		{ id: "sonnet", label: "Sonnet", group: "Latest" },
		{ id: "haiku", label: "Haiku", group: "Latest" },
		{ id: "claude-opus-6", label: "Opus 6", group: "Pinned releases" },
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
