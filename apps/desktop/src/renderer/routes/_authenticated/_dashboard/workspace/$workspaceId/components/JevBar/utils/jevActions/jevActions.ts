import type { WorkspaceStore } from "@superset/panes";
import type { PaneLayoutOp } from "@superset/shared/pane-layout-ops";
import type { AppCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider/collections";
import { runPaneLayoutOp } from "renderer/routes/_authenticated/utils/runPaneLayoutOp";
import { useWorkspaceSidebarStore } from "renderer/stores/workspace-sidebar-state";
import { useZenModeStore } from "renderer/stores/zen-mode";
import type { StoreApi } from "zustand";
import type { TerminalLauncher } from "../../../../hooks/useTerminalLauncher";
import type { PaneViewerData, TerminalPaneData } from "../../../../types";

type Side = "right" | "down";

export interface JevActionContext {
	collections: Pick<AppCollections, "workspaceLocalState">;
	workspaceId: string;
	store: StoreApi<WorkspaceStore<PaneViewerData>>;
	sidebarOpen: boolean;
	addTerminalTab: () => Promise<void>;
	launcher: TerminalLauncher;
	/** Starts one of the user's agents in a terminal of this workspace. */
	launchAgent: (
		agentId: string,
	) => Promise<{ terminalId: string; label: string }>;
}

/** Everything the Jev bar can do to a workspace window, one function each. */
export function createJevActions({
	collections,
	workspaceId,
	store,
	sidebarOpen,
	addTerminalTab,
	launcher,
	launchAgent,
}: JevActionContext) {
	const layoutOp = (op: PaneLayoutOp) =>
		runPaneLayoutOp(collections, workspaceId, op);

	const panesOf = (tabId: string) =>
		Object.keys(
			store.getState().tabs.find((tab) => tab.id === tabId)?.panes ?? {},
		);

	const newTerminalPane = (id?: string) => ({
		...(id && { id }),
		kind: "terminal",
		data: {
			terminalId: launcher.mint(),
			createOnAttach: true,
		} as TerminalPaneData,
	});

	const movePane = (paneId: string, targetPaneId: string, direction: Side) =>
		layoutOp({ type: "move", paneId, targetPaneId, direction });

	const addTerminalBeside = (tabId: string, beside: string, side: Side) => {
		const paneId = `pane-${crypto.randomUUID()}`;
		store.getState().splitPane({
			tabId,
			paneId: beside,
			position: side === "down" ? "bottom" : "right",
			newPane: newTerminalPane(paneId),
			selectNewPane: false,
		});
		return paneId;
	};

	const showSidebar = (open: boolean) => layoutOp({ type: "sidebar", open });

	/**
	 * Arranges a tab's panes into rows, top to bottom. A null cell becomes a
	 * new terminal. The first pane of each row goes under the row above it,
	 * then every row fills out to the right; each pane is placed once, so
	 * where it sat before does not matter.
	 */
	const setLayout = (tabId: string, rows: (string | null)[][]) => {
		const anyPane = panesOf(tabId)[0];
		if (!anyPane) return;
		const place = (cell: string | null, beside: string, side: Side) => {
			if (!cell) return addTerminalBeside(tabId, beside, side);
			if (cell !== beside) movePane(cell, beside, side);
			return cell;
		};
		const heads: string[] = [];
		for (const [first = null] of rows) {
			const above = heads.at(-1);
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
		layoutOp({ type: "equalize", tabId });
	};

	return {
		async openTerminal(name?: string) {
			const tabBefore = store.getState().activeTabId;
			await addTerminalTab();
			const { activeTabId, setTabTitleOverride } = store.getState();
			if (name && activeTabId && activeTabId !== tabBefore) {
				setTabTitleOverride({ tabId: activeTabId, titleOverride: name });
			}
		},

		/** Any agent from the user's settings, in a terminal tab of its own. */
		async startAgent(agentId: string, name?: string) {
			const { terminalId, label } = await launchAgent(agentId);
			store.getState().addTab({
				titleOverride: name,
				panes: [
					{
						kind: "terminal",
						titleOverride: label,
						data: { terminalId } as TerminalPaneData,
					},
				],
			});
		},

		openTool(tool: "changes" | "files" | "browser", url?: string) {
			layoutOp({ type: "open", tool, ...(url && { url }) });
		},

		closePanes(paneIds: string[]) {
			for (const paneId of paneIds) layoutOp({ type: "close", paneId });
		},

		focusPane(paneId: string) {
			layoutOp({ type: "focus", paneId });
		},

		renameTab(tabId: string, title: string) {
			store.getState().setTabTitleOverride({ tabId, titleOverride: title });
		},

		/** Up to three panes sit in one row; more go into two rows. */
		mergeTabs(tabIds: string[]) {
			const [target, ...others] = tabIds.filter(
				(tabId) => panesOf(tabId).length > 0,
			);
			const anchor = target && panesOf(target).at(-1);
			if (!target || !anchor || others.length === 0) return;
			const incoming = others.flatMap(panesOf);
			const panes = [...panesOf(target), ...incoming];
			for (const paneId of incoming) movePane(paneId, anchor, "right");
			const top =
				panes.length <= 3 ? panes.length : Math.ceil(panes.length / 2);
			setLayout(
				target,
				[panes.slice(0, top), panes.slice(top)].filter((row) => row.length > 0),
			);
			store.getState().setActiveTab(target);
		},

		unmergeTab(tabId: string) {
			for (const paneId of panesOf(tabId).slice(1)) {
				layoutOp({ type: "moveToNewTab", paneId });
			}
		},

		popOutPane(paneId: string) {
			layoutOp({ type: "moveToNewTab", paneId });
		},

		setLayout,

		splitPane(side: Side) {
			const active = store.getState().getActivePane();
			if (!active) return;
			store.getState().splitPane({
				tabId: active.tabId,
				paneId: active.pane.id,
				position: side === "down" ? "bottom" : "right",
				newPane: newTerminalPane(),
			});
		},

		showSidebar,

		/** Hides both side panels, or brings back the ones zen mode hid. */
		setZen(on?: boolean) {
			const leftPanel = useWorkspaceSidebarStore.getState();
			const zen = useZenModeStore.getState();
			if (on ?? zen.panelsBefore === null) {
				if (zen.panelsBefore === null) {
					zen.setPanelsBefore({
						left: !leftPanel.isCollapsed(),
						right: sidebarOpen,
					});
				}
				if (!leftPanel.isCollapsed()) leftPanel.toggleCollapsed();
				showSidebar(false);
				return;
			}
			const before = zen.panelsBefore ?? { left: true, right: false };
			zen.setPanelsBefore(null);
			if (before.left && leftPanel.isCollapsed()) leftPanel.toggleCollapsed();
			if (before.right) showSidebar(true);
		},
	};
}

export type JevActions = ReturnType<typeof createJevActions>;
