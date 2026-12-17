import { expect, test } from "bun:test";
import type {
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import {
	type HelperActions,
	helperExtension,
	helperStartNote,
} from "./helperTools.ts";

function helperTools(actions: HelperActions) {
	const tools = new Map<string, ToolDefinition>();
	helperExtension(actions)({
		registerTool: (tool: ToolDefinition) => void tools.set(tool.name, tool),
	} as unknown as ExtensionAPI);
	return async (name: string, params: Record<string, string>) => {
		const result = await tools
			.get(name)!
			.execute("call-1", params as never, undefined, undefined, {} as never);
		return (result.content[0] as { text: string }).text;
	};
}

test("agent_background starts a helper with its name and prompt and answers with its id at once", async () => {
	const started: unknown[] = [];
	const run = helperTools({
		start: async (input) => {
			started.push(input);
			return { id: "helper-1" };
		},
		message: async () => {},
	});
	expect(
		await run("agent_background", { name: " scout ", prompt: "Find rent" }),
	).toContain("the helper's id is helper-1");
	expect(started).toEqual([
		{ name: "scout", prompt: "Find rent", toolCallId: "call-1" },
	]);
});

test("agent_message sends the prompt to the helper by its id, and the API's refusal reaches the model", async () => {
	const sent: unknown[] = [];
	const run = helperTools({
		start: async () => ({ id: "unused" }),
		message: async (input) => {
			sent.push(input);
			if (input.prompt === "again") throw new Error("helper-1 is busy");
		},
	});
	expect(
		await run("agent_message", { id: "helper-1", prompt: "And bills?" }),
	).toStartWith("Sent:");
	expect(sent).toEqual([{ id: "helper-1", prompt: "And bills?" }]);
	expect(
		run("agent_message", { id: "helper-1", prompt: "again" }),
	).rejects.toThrow("helper-1 is busy");
});

test("a retried step is told whether its cut-off agent_background started a helper", async () => {
	const helpers: HelperActions = {
		start: async () => ({ id: "unused" }),
		message: async () => {},
		findStarted: async (toolCallId) =>
			toolCallId === "call-1" ? { id: "helper-1" } : null,
	};
	expect(await helperStartNote(helpers, "call-1")).toContain("helper-1");
	expect(await helperStartNote(helpers, "call-2")).toBe(
		"it did not start a helper.",
	);
});
