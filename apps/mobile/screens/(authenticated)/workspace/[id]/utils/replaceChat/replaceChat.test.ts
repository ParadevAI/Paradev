import { afterAll, beforeEach, expect, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

// The saved-tab store persists through `window.localStorage`.
registerDom();
afterAll(unregisterDom);
const { savedTab, useLastSessionTabStore } = await import(
	"@/screens/(authenticated)/stores/lastSessionTabStore"
);
const { backgroundChats, useBackgroundChatsStore } = await import(
	"../../stores/backgroundChatsStore"
);
const { usePendingPromptsStore } = await import(
	"../../stores/pendingPromptsStore"
);
const { replaceChat } = await import("./replaceChat");

const waiting = {
	commandId: "command",
	workspaceId: "workspace",
	content: [{ type: "text" as const, text: "waiting" }],
};
const tab = () => savedTab(useLastSessionTabStore.getState(), "workspace");

beforeEach(() => {
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	);
	useBackgroundChatsStore.setState(
		useBackgroundChatsStore.getInitialState(),
		true,
	);
	useLastSessionTabStore.setState(
		useLastSessionTabStore.getInitialState(),
		true,
	);
});

test("a resumed chat takes the queued prompts, the background sending and the saved tab of the chat it replaces", () => {
	usePendingPromptsStore.getState().queue("old", waiting);
	useBackgroundChatsStore.getState().show("old")();
	useLastSessionTabStore
		.getState()
		.setLastSessionTab("workspace", "old", "chat");

	replaceChat({
		workspaceId: "workspace",
		fromSessionId: "old",
		toSessionId: "new",
	});

	const pending = usePendingPromptsStore.getState().bySession;
	expect(Object.keys(pending)).toEqual(["new"]);
	expect(
		backgroundChats(pending, useBackgroundChatsStore.getState()),
	).toMatchObject([{ sessionId: "new", workspaceId: "workspace" }]);
	expect(tab()).toMatchObject({ terminalId: "new", kind: "chat" });
});

test("a workspace whose saved tab is another session keeps it", () => {
	useLastSessionTabStore
		.getState()
		.setLastSessionTab("workspace", "terminal", "terminal");

	replaceChat({
		workspaceId: "workspace",
		fromSessionId: "old",
		toSessionId: "new",
	});

	expect(tab()).toMatchObject({ terminalId: "terminal" });
});
