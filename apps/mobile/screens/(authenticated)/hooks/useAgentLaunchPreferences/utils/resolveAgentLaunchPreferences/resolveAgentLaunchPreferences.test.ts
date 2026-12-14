import { expect, test } from "bun:test";
import type { CatalogModel } from "@superset/shared/agent-models";
import { resolveAgentLaunchPreferences } from "./resolveAgentLaunchPreferences";

const catalog: CatalogModel[] = [
	{
		id: "gpt-5.5-medium",
		label: "GPT-5.5",
		efforts: [
			{ id: "medium", label: "Medium", model: "gpt-5.5-medium" },
			{ id: "xhigh", label: "xHigh", model: "gpt-5.5-extra-high" },
		],
	},
];

test("a remembered level id opens on its level until an effort is picked", () => {
	const resolve = (effortByAgent: Record<string, string>) =>
		resolveAgentLaunchPreferences(
			"cursor-agent",
			{ "cursor-agent": "gpt-5.5-extra-high" },
			effortByAgent,
			catalog,
			true,
		);
	expect(resolve({}).model?.id).toBe("gpt-5.5-medium");
	expect(resolve({}).effort?.id).toBe("xhigh");
	expect(resolve({ "cursor-agent": "medium" }).effort?.id).toBe("medium");
});

test("a saved Persistent pick launches only on terminal hosts that report it", () => {
	const astra = { id: "gpt-6.3-astra", label: "GPT-6.3 Astra" };
	const resolve = (model: CatalogModel) =>
		resolveAgentLaunchPreferences(
			"codex",
			{ codex: astra.id },
			{ codex: "persistent" },
			[model],
			true,
		);
	const olderHost = resolve(astra);
	expect(olderHost.efforts.at(-1)?.id).toBe("ultra");
	expect(olderHost.effort).toBeNull();
	const persistent = { id: "persistent", label: "Persistent" };
	expect(resolve({ ...astra, efforts: [persistent] }).effort).toEqual(
		persistent,
	);
});
