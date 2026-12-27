import {
	createWorkspaceStore,
	type Pane,
	type Tab,
	type WorkspaceState,
} from "@superset/panes";
import type { PaneViewerData } from "../../../../../../types";
import { findTerminalPaneLocation } from "../../../../../../utils/focusTerminalPane";
import { getPaneKey } from "../../../../../../utils/getPaneKey";

const EMPTY_LAYOUT: WorkspaceState<PaneViewerData> = {
	version: 1,
	tabs: [],
	activeTabId: null,
};

export function restoreInSavedLayout(
	saved: WorkspaceState<PaneViewerData> | undefined,
	terminal: {
		terminalId: string;
		pane: Pane<PaneViewerData>;
		slot: { tab: Tab<PaneViewerData>; index: number } | null;
	},
): WorkspaceState<PaneViewerData> | null {
	const scratch = createWorkspaceStore<PaneViewerData>({
		initialState: saved ?? EMPTY_LAYOUT,
		getPaneKey,
	});
	if (findTerminalPaneLocation(scratch.getState(), terminal.terminalId)) {
		return null;
	}
	if (terminal.slot) scratch.getState().insertTab(terminal.slot);
	else scratch.getState().addTab({ panes: [terminal.pane] });
	const { version, tabs, activeTabId } = scratch.getState();
	return { version, tabs, activeTabId };
}
