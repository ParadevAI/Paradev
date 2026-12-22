import { expect, test } from "bun:test";
import type {
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import {
	type AutomationActions,
	automationsExtension,
	type OwnAutomation,
} from "./automationsTool.ts";

const WATCH: OwnAutomation = {
	id: "a1",
	name: "Watch #support",
	prompt: "Tell the chat about new questions.",
	paused: false,
	here: true,
	madeBy: "you",
	triggers: [
		{
			id: "t1",
			kind: "slack",
			event: "message_in_channel",
			channels: ["C1"],
		},
	],
	names: { C1: "#support" },
};

function automationsTool() {
	const calls: unknown[][] = [];
	const said = async (...call: unknown[]) => {
		calls.push(call);
		return WATCH;
	};
	const actions: AutomationActions = {
		list: async () => [
			WATCH,
			{ ...WATCH, id: "a2", paused: true, here: false },
		],
		options: async ({ source }) => ({
			source,
			lists: [
				{
					field: "channels",
					total: 2,
					options: [{ id: "C1", name: "#support" }],
				},
			],
		}),
		create: (...args) => said("create", ...args),
		update: (...args) => said("update", ...args),
		pause: (...args) => said("pause", ...args),
		resume: (...args) => said("resume", ...args),
		delete: async (...args) => void (await said("delete", ...args)),
	};
	let tool: ToolDefinition | undefined;
	automationsExtension(actions)({
		registerTool: (t: ToolDefinition) => void (tool = t),
	} as unknown as ExtensionAPI);
	const run = async (params: object) => {
		const result = await tool!.execute(
			"call-1",
			params as never,
			undefined,
			undefined,
			{} as never,
		);
		return (result.content[0] as { text: string }).text;
	};
	return { run, calls };
}

test("creates with the call's id, so a retried step does not create twice", async () => {
	const { run, calls } = automationsTool();
	const input = {
		name: WATCH.name,
		prompt: WATCH.prompt,
		triggers: [{ kind: "slack" }],
	};
	expect(await run({ action: "create", ...input })).toStartWith("Created. ");
	expect(calls).toEqual([["create", input, "call-1"]]);
});

test("lists each automation with its state, its triggers and the names of their ids", async () => {
	const text = await automationsTool().run({ action: "list" });
	expect(text).toContain('a1 "Watch #support" (active, made by you)');
	expect(text).toContain("C1 is #support");
	expect(text).toContain("(paused, made by you, runs in another chat)");
});

test("looks up the ids a trigger needs", async () => {
	expect(
		await automationsTool().run({ action: "options", source: "slack" }),
	).toBe("channels:\n- #support: C1\n(1 more: search for a name)");
});

test("pauses, resumes and deletes by id, and refuses without one", async () => {
	const { run, calls } = automationsTool();
	for (const action of ["pause", "resume", "delete"])
		await run({ action, id: "a1" });
	expect(calls).toEqual([
		["pause", "a1", "call-1"],
		["resume", "a1", "call-1"],
		["delete", "a1", "call-1"],
	]);
	expect(run({ action: "pause" })).rejects.toThrow("id");
});
