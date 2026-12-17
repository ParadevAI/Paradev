import { expect, test } from "bun:test";
import { helperStep, isFunctionStep, toolPathStep } from "./fauxToolPaths.ts";

test("the instructions answer reads past a heading inside AGENTS.md", () => {
	const context = {
		messages: [
			{
				role: "system",
				sections: {
					owner:
						"## Your owner's instructions\n\nFile: /agent/AGENTS.md.\n\n## Replying in chats\n\nUse `reply`.\nSign off with KIWI.",
					next: "## Your connected apps\n\nNone.",
				},
			},
		],
	};
	const step = toolPathStep(context, "what do your instructions say", []);
	expect(step?.content).toEqual([
		expect.objectContaining({
			text: "My instructions end with: Sign off with KIWI.",
		}),
	]);
});

const tools = (names: string[]) => ({
	role: "system",
	toolsAdded: names.map((name) => ({ name })),
});

test("a function turn's step is told apart by its agent tool", () => {
	const step = toolPathStep(
		{ messages: [tools(["bash", "agent", "send_message"])] },
		"start helper scout: find the rent",
		[],
	);
	expect(step?.content).toEqual([
		expect.objectContaining({
			name: "agent",
			arguments: expect.objectContaining({
				name: "scout",
				prompt: "find the rent",
			}),
		}),
	]);
	expect(isFunctionStep({ messages: [tools(["bash", "agent"])] })).toBe(true);
	expect(
		isFunctionStep({ messages: [tools(["bash", "bash_background"])] }),
	).toBe(false);
});

test("a slow helper works before it answers with what its Dev told it", () => {
	const working = helperStep({
		messages: [{ role: "user", content: "Task: slowly count the files" }],
	});
	expect(working?.stopReason).toBe("toolUse");
	const told = helperStep({
		messages: [
			{ role: "user", content: "Task: slowly count the files" },
			...Array.from({ length: 5 }, () => [
				{ role: "assistant", content: [] },
				{ role: "toolResult", content: [] },
			]).flat(),
			{ role: "user", content: "Message from your Dev:\nonly .ts files" },
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [] },
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [] },
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [] },
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [] },
			{ role: "assistant", content: [] },
			{ role: "toolResult", content: [] },
		],
	});
	expect(told?.content).toEqual([
		expect.objectContaining({
			text: "Done: slowly count the files (heard: only .ts files)",
		}),
	]);
	expect(
		helperStep({ messages: [{ role: "user", content: "## New message" }] }),
	).toBeUndefined();
});
