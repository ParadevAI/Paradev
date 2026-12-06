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
