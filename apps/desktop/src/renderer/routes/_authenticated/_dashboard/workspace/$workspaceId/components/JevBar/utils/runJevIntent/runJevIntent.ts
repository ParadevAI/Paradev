import type { WorkspaceStore } from "@superset/panes";
import { quoteShellToken } from "@superset/shared/agent-prompt-launch";
import type { JevIntent } from "main/lib/jev/jev-types";
import type { AppCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider/collections";
import { runPaneLayoutOp } from "renderer/routes/_authenticated/utils/runPaneLayoutOp";
import { useWorkspaceSidebarStore } from "renderer/stores/workspace-sidebar-state";
import { useZenModeStore } from "renderer/stores/zen-mode";
import type { StoreApi } from "zustand";
import type { TerminalLauncher } from "../../../../hooks/useTerminalLauncher";
import type { PaneViewerData, TerminalPaneData } from "../../../../types";

const CLAUDE_COMMAND = "claude --dangerously-skip-permissions";

export async function runJevIntent(
	intent: JevIntent,
	{
		collections,
		workspaceId,
		store,
		sidebarOpen,
		addTerminalTab,
		launcher,
	}: {
		collections: Pick<AppCollections, "workspaceLocalState">;
		workspaceId: string;
		store: StoreApi<WorkspaceStore<PaneViewerData>>;
		sidebarOpen: boolean;
		addTerminalTab: () => Promise<void>;
		launcher: TerminalLauncher;
	},
): Promise<void> {
	switch (intent.type) {
		case "newTerminal": {
			const tabBefore = store.getState().activeTabId;
			await addTerminalTab();
			const state = store.getState();
			if (intent.name && state.activeTabId && state.activeTabId !== tabBefore) {
				state.setTabTitleOverride({
					tabId: state.activeTabId,
					titleOverride: intent.name,
				});
			}
			return;
		}
		case "newAgent": {
			const command = intent.name
				? `${CLAUDE_COMMAND} --name ${quoteShellToken(intent.name)}`
				: CLAUDE_COMMAND;
			const terminalId = await launcher.create({ command });
			store.getState().addTab({
				titleOverride: intent.name,
				panes: [{ kind: "terminal", data: { terminalId } as TerminalPaneData }],
			});
			return;
		}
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
		case "renameTab":
			store.getState().setTabTitleOverride({
				tabId: intent.tabId,
				titleOverride: intent.title,
			});
			return;
		case "zen": {
			const leftPanel = useWorkspaceSidebarStore.getState();
			const zen = useZenModeStore.getState();
			const showRightPanel = (open: boolean) =>
				runPaneLayoutOp(collections, workspaceId, { type: "sidebar", open });
			if (intent.on ?? zen.panelsBefore === null) {
				if (zen.panelsBefore === null) {
					zen.setPanelsBefore({
						left: !leftPanel.isCollapsed(),
						right: sidebarOpen,
					});
				}
				if (!leftPanel.isCollapsed()) leftPanel.toggleCollapsed();
				showRightPanel(false);
				return;
			}
			const before = zen.panelsBefore ?? { left: true, right: false };
			zen.setPanelsBefore(null);
			if (before.left && leftPanel.isCollapsed()) leftPanel.toggleCollapsed();
			if (before.right) showRightPanel(true);
			return;
		}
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
						terminalId: launcher.mint(),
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
