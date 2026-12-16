import { expect, test } from "bun:test";
import type { CatalogModel } from "@superset/shared/agent-models";
import {
	resolveAgentLaunchPreferences,
	resolveHostLaunchPreferences,
} from "./resolveAgentLaunchPreferences";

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
		resolveAgentLaunchPreferences({
			presetId: "cursor-agent",
			modelByAgent: { "cursor-agent": "gpt-5.5-extra-high" },
			effortByAgent,
			surface: "terminal",
			discoveredModels: catalog,
			settled: true,
		});
	expect(resolve({}).model?.id).toBe("gpt-5.5-medium");
	expect(resolve({}).effort?.id).toBe("xhigh");
	expect(resolve({ "cursor-agent": "medium" }).effort?.id).toBe("medium");
});

test("a saved Persistent pick launches only on terminal hosts that report it", () => {
	const astra = { id: "gpt-6.3-astra", label: "GPT-6.3 Astra" };
	const resolve = (model: CatalogModel) =>
		resolveAgentLaunchPreferences({
			presetId: "codex",
			modelByAgent: { codex: astra.id },
			effortByAgent: { codex: "persistent" },
			surface: "terminal",
			discoveredModels: [model],
			settled: true,
		});
	const olderHost = resolve(astra);
	expect(olderHost.efforts.at(-1)?.id).toBe("ultra");
	expect(olderHost.effort).toBeNull();
	const persistent = { id: "persistent", label: "Persistent" };
	expect(resolve({ ...astra, efforts: [persistent] }).effort).toEqual(
		persistent,
	);
});

test("a launch asks the terminal host only about a saved Persistent pick", async () => {
	const astra = { id: "gpt-6.3-astra", label: "GPT-6.3 Astra" };
	const persistent = { id: "persistent", label: "Persistent" };
	const saved = (
		effort: string,
		surface: "chat" | "terminal" = "terminal",
	) => ({
		presetId: "codex",
		modelByAgent: { codex: astra.id },
		effortByAgent: { codex: effort },
		surface,
	});
	let asked = 0;
	const reports = async () => {
		asked += 1;
		return [{ ...astra, efforts: [persistent] }];
	};

	expect(
		(await resolveHostLaunchPreferences(saved("high"), reports)).effort?.id,
	).toBe("high");
	expect(
		(await resolveHostLaunchPreferences(saved("persistent", "chat"), reports))
			.effort?.id,
	).toBe("persistent");
	expect(asked).toBe(0);

	const reported = await resolveHostLaunchPreferences(
		saved("persistent"),
		reports,
	);
	expect(reported.effort).toEqual(persistent);
	expect(asked).toBe(1);

	const unreachable = await resolveHostLaunchPreferences(
		saved("persistent"),
		async () => {
			throw new Error("offline");
		},
	);
	expect(unreachable.model?.id).toBe(astra.id);
	expect(unreachable.effort).toBeNull();
});
