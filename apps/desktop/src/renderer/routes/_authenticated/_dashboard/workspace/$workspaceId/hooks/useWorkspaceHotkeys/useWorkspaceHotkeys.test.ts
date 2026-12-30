import { expect, test } from "bun:test";
import { createWorkspaceStore } from "@superset/panes";
import type { PaneViewerData } from "../../types";
import type { OpenNewChat } from "../useAgentSessionLauncher";
import { splitRight } from "./useWorkspaceHotkeys";

test("a delayed chat split stays beside the pane that requested it", () => {
	const store = createWorkspaceStore<PaneViewerData>();
	const browser = {
		kind: "browser",
		data: { url: "about:blank" } as PaneViewerData,
	};
	store.getState().addTab({ panes: [browser] });
	let placement: Parameters<OpenNewChat>[0];
	splitRight(
		store.getState(),
		"chat",
		async (place) => {
			placement = place;
			return null;
		},
		{ mint: () => "unused" },
	);
	store.getState().addTab({ panes: [browser] });
	if (typeof placement !== "function")
		throw new Error("Expected a split target");
	placement({
		kind: "chat-v3",
		data: { terminalId: "chat", sessionId: null } as PaneViewerData,
	});
	expect(
		store
			.getState()
			.tabs.map((tab) => Object.values(tab.panes).map((pane) => pane.kind)),
	).toEqual([["browser", "chat-v3"], ["browser"]]);
});
