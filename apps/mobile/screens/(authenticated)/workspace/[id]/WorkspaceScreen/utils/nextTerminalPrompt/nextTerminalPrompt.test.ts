import { beforeEach, expect, test } from "bun:test";
import { usePendingPromptsStore } from "../../../stores/pendingPromptsStore";
import { nextTerminalPrompt } from "./nextTerminalPrompt";

const prompt = (value: string) => ({
	commandId: value,
	workspaceId: "workspace",
	content: [{ type: "text" as const, text: value }],
});
const state = () => usePendingPromptsStore.getState();

beforeEach(() =>
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	),
);

test("a terminal gets the prompt typed in this run, not the one an earlier run saved", () => {
	state().begin("user");
	state().restore(
		{ ownerId: "user", bySession: { tab: [prompt("old")] } },
		"user",
	);
	state().queue("tab", prompt("typed now"));

	expect(nextTerminalPrompt("tab")).toEqual([
		{ type: "text", text: "typed now" },
	]);
	expect(state().bySession.tab?.map((entry) => entry.commandId)).toEqual([
		"typed now",
	]);
});

test("a terminal with only prompts from an earlier run gets none", () => {
	state().begin("user");
	state().restore(
		{ ownerId: "user", bySession: { tab: [prompt("old")] } },
		"user",
	);

	expect(nextTerminalPrompt("tab")).toBeUndefined();
	expect(state().bySession).toEqual({});
});
