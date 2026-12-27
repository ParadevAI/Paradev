import type { Pane } from "@superset/panes";
import { isCloudLaunchHeld } from "renderer/stores/workspace-creates/pendingCloudLaunch";
import type { ChatPaneData, PaneViewerData } from "../../../../types";
import { ignoreChatTerminal } from "../../../../utils/closedChatSessions";

/** The box cannot stop a chat it has not made yet, so closing only keeps its tab from coming back. */
export function closeHeldCloudLaunch(pane: Pane<PaneViewerData>): boolean {
	const data = pane.data as ChatPaneData;
	if (!isCloudLaunchHeld(data)) return false;
	ignoreChatTerminal(data.terminalId);
	return true;
}
