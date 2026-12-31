import { afterAll, beforeEach, expect, test } from "bun:test";
import type { UserMessage } from "@superset/chat/protocol";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { savedTab, useLastSessionTabStore } = await import(
	"../../../../stores/lastSessionTabStore"
);
const { followEditedChat, useMessageEditStore } = await import(
	"./messageEditStore"
);

beforeEach(() => useMessageEditStore.setState({ edits: {}, sending: {} }));

const lastTab = () =>
	savedTab(useLastSessionTabStore.getState(), "workspace")?.terminalId;
const lastOpened = (sessionId: string) =>
	useLastSessionTabStore
		.getState()
		.setLastSessionTab("workspace", sessionId, "chat");
const edited = { workspaceId: "workspace", editedId: "old", nextId: "new" };

test("the workspace moves from the edited chat to the new one", () => {
	lastOpened("old");
	followEditedChat(edited);
	expect(lastTab()).toBe("new");
	expect(useMessageEditStore.getState().nextChat).toEqual({ old: "new" });
	useMessageEditStore.getState().opened("old");
	expect(useMessageEditStore.getState().nextChat).toEqual({});
});

test("an edit does not move a user who went to another chat", () => {
	lastOpened("other");
	followEditedChat(edited);
	expect(lastTab()).toBe("other");
	expect(useMessageEditStore.getState().nextChat).toEqual({});
});

const MESSAGE: UserMessage = {
	id: "u1",
	kind: "user_message",
	startedAtMs: 1,
	content: [{ type: "text", text: "fix teh typo" }],
};

test("an edit starts from the sent text and keeps what is typed, per chat", () => {
	const { start, setText } = useMessageEditStore.getState();
	start("a", MESSAGE);
	expect(useMessageEditStore.getState().edits.a?.text).toBe("fix teh typo");
	setText("a", "fix the typo");
	setText("b", "not open");
	expect(useMessageEditStore.getState().edits).toEqual({
		a: { message: MESSAGE, text: "fix the typo" },
	});
	useMessageEditStore.getState().cancel("a");
	expect(useMessageEditStore.getState().edits).toEqual({});
});

test("an edit that is being sent cannot be cancelled", () => {
	useMessageEditStore.getState().start("a", MESSAGE);
	useMessageEditStore.setState({ sending: { a: true } });
	useMessageEditStore.getState().cancel("a");
	expect(useMessageEditStore.getState().edits.a?.message.id).toBe("u1");
});
