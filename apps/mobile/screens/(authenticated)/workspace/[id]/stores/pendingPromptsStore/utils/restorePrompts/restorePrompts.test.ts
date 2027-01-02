import { expect, test } from "bun:test";
import { restorePrompts } from "./restorePrompts";

const prompt = (commandId: string) => ({
	commandId,
	workspaceId: "workspace",
	content: [{ type: "text" as const, text: commandId }],
});
const ids = (prompts: { commandId: string }[] | undefined) =>
	prompts?.map((entry) => entry.commandId);

test("a new start puts the prompts a screen had ahead of the ones that waited, each once", () => {
	const restored = restorePrompts(
		{
			withScreen: { chat: [prompt("on-screen")], other: [prompt("alone")] },
			bySession: { chat: [prompt("waiting"), prompt("on-screen")] },
		},
		{ chat: [prompt("new")] },
	);

	expect(ids(restored.chat)).toEqual(["on-screen", "waiting", "new"]);
	expect(ids(restored.other)).toEqual(["alone"]);
});

test("nothing saved keeps the prompts queued since the start", () => {
	expect(
		ids(restorePrompts(undefined, { chat: [prompt("new")] }).chat),
	).toEqual(["new"]);
});
