import { expect, test } from "bun:test";
import { createWorkspaceStore } from "@superset/panes";
import type { ChatPaneData, PaneViewerData } from "../../../../types";
import { visibleMainChat } from "./visibleMainChat";

function found(...panes: [id: string, data?: Partial<ChatPaneData>][]) {
	const store = createWorkspaceStore<PaneViewerData>();
	for (const [id, data] of panes) {
		store.getState().addTab({
			panes: [
				data
					? {
							id,
							kind: "chat-v3",
							data: { terminalId: id, sessionId: id, ...data },
						}
					: { id, kind: "files", data: { kind: "files" } },
			],
		});
	}
	return visibleMainChat(store.getState())?.id;
}

test("finds the chat on screen, else the only one, and never guesses", () => {
	expect(found(["a", {}], ["b", {}])).toBe("b");
	expect(found(["a", {}], ["files"])).toBe("a");
	expect(found(["a", {}], ["b", {}], ["files"])).toBeUndefined();
});

test("skips side chats and chats that never started", () => {
	expect(
		found(
			["side", { sideChat: { copiedPrompts: 1 } }],
			["new", { sessionId: null }],
		),
	).toBeUndefined();
});
