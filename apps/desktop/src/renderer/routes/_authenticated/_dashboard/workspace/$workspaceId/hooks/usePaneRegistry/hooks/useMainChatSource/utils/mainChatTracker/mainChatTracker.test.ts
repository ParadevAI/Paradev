import { expect, test } from "bun:test";
import { createWorkspaceStore } from "@superset/panes";
import type { PaneViewerData } from "../../../../../../types";
import { createMainChatTracker } from "./mainChatTracker";

function storeWith(...chatIds: string[]) {
	const store = createWorkspaceStore<PaneViewerData>();
	for (const id of chatIds) {
		store.getState().addTab({
			panes: [{ id, kind: "chat-v3", data: { terminalId: id, sessionId: id } }],
		});
	}
	return store;
}

test("a tab opened over the restored chat leaves that chat as the source", () => {
	const center = storeWith("a", "b");
	const tracker = createMainChatTracker([center, storeWith("c")]);
	const stop = tracker.track();
	center.getState().addTab({
		panes: [{ kind: "files", data: { kind: "files" } }],
	});
	expect(tracker.getSnapshot()?.id).toBe("b");
	stop();
});
