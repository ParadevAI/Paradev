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

test("does not pick between two chats in one tab when neither is active", () => {
	const store = createWorkspaceStore<PaneViewerData>();
	const chat = (id: string) => ({
		id,
		kind: "chat-v3",
		data: { terminalId: id, sessionId: id },
	});
	store.getState().addTab({
		panes: [
			chat("a"),
			chat("b"),
			{ id: "t", kind: "terminal", data: { terminalId: "t" } },
		],
		activePaneId: "t",
	});
	expect(visibleMainChat(store.getState())).toBeUndefined();
	store.getState().focusPane("b");
	expect(visibleMainChat(store.getState())?.id).toBe("b");
});
