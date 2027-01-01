import { expect, test } from "bun:test";
import { createWorkspaceStore } from "@superset/panes";
import type { ChatPaneData, PaneViewerData } from "../../../../../../types";
import { findMainChat } from "./findMainChat";

function stateWith(...panes: [id: string, data?: Partial<ChatPaneData>][]) {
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
	return store.getState();
}

test("copies the chat shown in the center, before one active in the right pane", () => {
	const center = stateWith(["a", {}], ["b", {}]);
	const right = stateWith(["c", {}]);
	expect(findMainChat([center, right], "c")?.id).toBe("b");
});

test("falls back to the chat active last when the center shows no chat", () => {
	const center = stateWith(["a", {}], ["b", {}], ["files"]);
	expect(findMainChat([center], "b")?.id).toBe("b");
	expect(findMainChat([center], null)?.id).toBe("a");
});

test("prefers a chat shown in the right pane when nothing was active yet", () => {
	const right = stateWith(["a", {}], ["b", {}]);
	expect(findMainChat([stateWith(["files"]), right], null)?.id).toBe("b");
});

test("finds nothing when only side chats and chats that never started are open", () => {
	const center = stateWith(["new", { sessionId: null }]);
	const right = stateWith(["side", { sideChat: true }]);
	expect(findMainChat([center, right], "side")).toBeNull();
});
