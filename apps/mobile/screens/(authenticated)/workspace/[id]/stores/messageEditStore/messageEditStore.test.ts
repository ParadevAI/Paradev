import { afterAll, expect, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { savedTab, useLastSessionTabStore } = await import(
	"../../../../stores/lastSessionTabStore"
);
const { followEditedChat, useMessageEditStore } = await import(
	"./messageEditStore"
);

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
