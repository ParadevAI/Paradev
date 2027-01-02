import { expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { createHostClient } from "../../links";
import { agentsModels } from "./models";

const CONFIG_ID = "00000000-0000-4000-8000-000000000001";
const CUSTOM_ID = "00000000-0000-4000-8000-000000000002";

function setup(experimentalChat: boolean) {
	let modelsInput: unknown;
	const host = createHostClient(async (path, _type, input) => {
		if (path === "settings.agentConfigs.list") {
			return [
				{ id: CONFIG_ID, presetId: "claude", command: "claude" },
				{ id: CUSTOM_ID, presetId: "custom-work", command: "claude" },
			];
		}
		modelsInput = input;
		return {
			availability: "reported",
			defaultModel: { id: "opus", label: "Opus" },
			models: [
				{ id: "opus", label: "Opus" },
				{ id: "haiku", label: "Haiku", efforts: [{ id: "low", label: "Low" }] },
				{ id: "mini", label: "Mini", efforts: [] },
			],
		};
	});
	const ctx = {
		host: async () => host,
		api: {
			userSettings: { get: { query: async () => ({ experimentalChat }) } },
		},
	} as unknown as ToolContext;
	return { ctx, modelsInput: () => modelsInput };
}

test("lists reported efforts, even none, else the preset's bundled efforts", async () => {
	const { ctx } = setup(false);

	const output = await agentsModels.run(
		{ hostId: "host-1", agent: CONFIG_ID },
		ctx,
	);

	expect(output).toEqual({
		agent: CONFIG_ID,
		surface: "terminal",
		availability: "reported",
		defaultModel: "opus",
		models: [
			{
				id: "opus",
				label: "Opus",
				efforts: ["low", "medium", "high", "xhigh", "max"],
			},
			{ id: "haiku", label: "Haiku", efforts: ["low"] },
			{ id: "mini", label: "Mini", efforts: [] },
		],
	});
});

test("asks the host for the surface the chat setting picks unless one is given", async () => {
	const fromSetting = setup(true);
	await agentsModels.run(
		{ hostId: "host-1", agent: "claude" },
		fromSetting.ctx,
	);
	expect(fromSetting.modelsInput()).toEqual({
		agent: "claude",
		surface: "chat",
	});

	const explicit = setup(true);
	await agentsModels.run(
		{ hostId: "host-1", agent: "claude", surface: "terminal" },
		explicit.ctx,
	);
	expect(explicit.modelsInput()).toEqual({
		agent: "claude",
		surface: "terminal",
	});
});

test("reads efforts as the agent a custom chat instance launches", async () => {
	const { ctx } = setup(false);

	const chat = await agentsModels.run(
		{ hostId: "host-1", agent: CUSTOM_ID, surface: "chat" },
		ctx,
	);
	const terminal = await agentsModels.run(
		{ hostId: "host-1", agent: CUSTOM_ID, surface: "terminal" },
		ctx,
	);

	expect(chat.models.map((model) => model.efforts)).toEqual([
		["low", "medium", "high", "xhigh", "max"],
		["low"],
		[],
	]);
	expect(terminal.models.map((model) => model.efforts)).toEqual([[], [], []]);
});

test("rejects an agent the host has not configured", async () => {
	const { ctx, modelsInput } = setup(false);

	await expect(
		agentsModels.run({ hostId: "host-1", agent: "cluade" }, ctx),
	).rejects.toThrow(
		'No agent "cluade" on this host. Configured agents: claude, custom-work.',
	);
	expect(modelsInput()).toBeUndefined();
});
