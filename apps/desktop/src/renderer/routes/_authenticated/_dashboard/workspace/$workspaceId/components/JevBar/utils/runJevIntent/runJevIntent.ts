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
		case "mergeTabs": {
			const { tabs } = store.getState();
			const [target, ...others] = intent.tabIds.flatMap(
				(tabId) => tabs.find((tab) => tab.id === tabId) ?? [],
			);
			if (!target || others.length === 0) return;
			const anchors = Object.keys(target.panes);
			const incoming = others.flatMap((tab) => Object.keys(tab.panes));
			const lastAnchor = anchors.at(-1);
			if (!lastAnchor) return;
			const move = (
				paneId: string,
				targetPaneId: string,
				direction: "right" | "down",
			) =>
				runPaneLayoutOp(collections, workspaceId, {
					type: "move",
					paneId,
					targetPaneId,
					direction,
				});
			// Up to three panes sit in one row; more go into two rows.
			const total = anchors.length + incoming.length;
			const columns =
				anchors.length > 1 || total <= 3 ? total : Math.ceil(total / 2);
			const topRow = [lastAnchor];
			let filledBelow = 0;
			for (const paneId of incoming) {
				const beside = topRow.at(-1);
				const above = topRow[filledBelow];
				if (topRow.length < columns - anchors.length + 1 && beside) {
					move(paneId, beside, "right");
					topRow.push(paneId);
				} else if (above) {
					move(paneId, above, "down");
					filledBelow += 1;
				}
			}
			runPaneLayoutOp(collections, workspaceId, {
				type: "equalize",
				tabId: target.id,
			});
			store.getState().setActiveTab(target.id);
			return;
		}
		case "unmergeTab": {
			const tab = store
				.getState()
				.tabs.find((candidate) => candidate.id === intent.tabId);
			for (const paneId of Object.keys(tab?.panes ?? {}).slice(1)) {
				runPaneLayoutOp(collections, workspaceId, {
					type: "moveToNewTab",
					paneId,
				});
			}
			return;
		}
		case "popOutPane":
			runPaneLayoutOp(collections, workspaceId, {
				type: "moveToNewTab",
				paneId: intent.paneId,
			});
			return;
		case "layout": {
			const { tabId, rows } = intent;
			const tab = store
				.getState()
				.tabs.find((candidate) => candidate.id === tabId);
			const anyPane = Object.keys(tab?.panes ?? {})[0];
			if (!anyPane) return;
			// Puts a pane next to another: an open one is moved there, an empty
			// cell gets a new terminal.
			const place = (
				cell: string | null,
				beside: string,
				direction: "right" | "down",
			): string => {
				if (cell) {
					if (cell !== beside) {
						runPaneLayoutOp(collections, workspaceId, {
							type: "move",
							paneId: cell,
							targetPaneId: beside,
							direction,
						});
					}
					return cell;
				}
				const paneId = `pane-${crypto.randomUUID()}`;
				store.getState().splitPane({
					tabId,
					paneId: beside,
					position: direction === "down" ? "bottom" : "right",
					newPane: {
						id: paneId,
						kind: "terminal",
						data: {
							terminalId: launcher.mint(),
							createOnAttach: true,
						} as TerminalPaneData,
					},
					selectNewPane: false,
				});
				return paneId;
			};
			// The first pane of each row goes under the row above it, then
			// every row fills out to the right. Each pane is placed once, so
			// where it sat before does not matter.
			const heads: string[] = [];
			for (const row of rows) {
				const above = heads.at(-1);
				const first = row[0] ?? null;
				heads.push(
					above
						? place(first, above, "down")
						: (first ?? place(null, anyPane, "down")),
				);
			}
			rows.forEach((row, index) => {
				let previous = heads[index];
				for (const cell of row.slice(1)) {
					if (!previous) return;
					previous = place(cell, previous, "right");
				}
			});
			runPaneLayoutOp(collections, workspaceId, { type: "equalize", tabId });
			return;
		}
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
