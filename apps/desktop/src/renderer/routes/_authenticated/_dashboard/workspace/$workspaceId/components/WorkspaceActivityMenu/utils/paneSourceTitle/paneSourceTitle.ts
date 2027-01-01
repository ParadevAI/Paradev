import type { WorkspaceState } from "@superset/panes";
import type { ChatPaneData, PaneViewerData } from "../../../../types";
import { chatPaneLabel } from "../../../../utils/chatPaneLabel";

export function paneSourceTitle(
	states: readonly WorkspaceState<PaneViewerData>[],
	terminalId: string,
): string | undefined {
	for (const state of states)
		for (const tab of state.tabs)
			for (const pane of Object.values(tab.panes)) {
				const data = pane.data as { terminalId?: string; chatTitle?: string };
				if (data.terminalId !== terminalId) continue;
				const label =
					pane.kind === "chat-v3"
						? chatPaneLabel(pane.data as ChatPaneData)
						: data.chatTitle;
				return pane.titleOverride || label || tab.titleOverride;
			}
	return undefined;
}
