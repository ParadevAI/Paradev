import type { WorkspaceStore } from "@superset/panes";
import type { JevIntent } from "main/lib/jev/jev-types";
import type { AppCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider/collections";
import { runPaneLayoutOp } from "renderer/routes/_authenticated/utils/runPaneLayoutOp";
import type { StoreApi } from "zustand";
import type { PaneViewerData, TerminalPaneData } from "../../../../types";

export function runJevIntent(
	intent: JevIntent,
	{
		collections,
		workspaceId,
		store,
		addTerminalTab,
		mintTerminalId,
	}: {
		collections: Pick<AppCollections, "workspaceLocalState">;
		workspaceId: string;
		store: StoreApi<WorkspaceStore<PaneViewerData>>;
		addTerminalTab: () => Promise<void>;
		mintTerminalId: () => string;
	},
): void {
	switch (intent.type) {
		case "newTerminal":
			void addTerminalTab();
			return;
		case "openTool":
			runPaneLayoutOp(collections, workspaceId, {
				type: "open",
				tool: intent.tool,
				...(intent.url && { url: intent.url }),
			});
			return;
		case "closePanes":
			for (const paneId of intent.paneIds) {
				runPaneLayoutOp(collections, workspaceId, { type: "close", paneId });
			}
			return;
		case "focusPane":
			runPaneLayoutOp(collections, workspaceId, {
				type: "focus",
				paneId: intent.paneId,
			});
			return;
		case "split": {
			const state = store.getState();
			const active = state.getActivePane();
			if (!active) return;
			state.splitPane({
				tabId: active.tabId,
				paneId: active.pane.id,
				position: intent.direction === "down" ? "bottom" : "right",
				newPane: {
					kind: "terminal",
					data: {
						terminalId: mintTerminalId(),
						createOnAttach: true,
					} as TerminalPaneData,
				},
			});
			return;
		}
		case "sidebar":
			runPaneLayoutOp(collections, workspaceId, {
				type: "sidebar",
				open: intent.open,
			});
			return;
	}
}
