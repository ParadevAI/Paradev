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
		"mac",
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

test("Split Right from a terminal creates a chat on Mac and a terminal elsewhere", () => {
	for (const platform of ["mac", "windows", "linux"] as const) {
		const store = createWorkspaceStore<PaneViewerData>();
		store.getState().addTab({
			panes: [
				{
					kind: "terminal",
					data: { terminalId: "existing" } as PaneViewerData,
				},
			],
		});
		splitRight(
			store.getState(),
			platform,
			async (place) => {
				if (typeof place !== "function")
					throw new Error("Expected a split target");
				place({
					kind: "chat-v3",
					data: { terminalId: "chat", sessionId: null } as PaneViewerData,
				});
				return null;
			},
			{ mint: () => "new" },
		);
		expect(store.getState().getActivePane()?.pane.kind).toBe(
			platform === "mac" ? "chat-v3" : "terminal",
		);
	}
});
