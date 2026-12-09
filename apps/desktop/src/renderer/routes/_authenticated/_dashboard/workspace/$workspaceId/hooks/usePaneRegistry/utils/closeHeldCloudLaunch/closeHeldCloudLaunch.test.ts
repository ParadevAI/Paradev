import { expect, test } from "bun:test";
import type { Pane } from "@superset/panes";
import type { ChatPaneData, PaneViewerData } from "../../../../types";
import { isChatTerminalIgnored } from "../../../../utils/closedChatSessions";
import { closeHeldCloudLaunch } from "./closeHeldCloudLaunch";

const chatPane = (data: ChatPaneData): Pane<PaneViewerData> =>
	({ id: "pane", kind: "chat-v3", data }) as Pane<PaneViewerData>;

test("closing a pane that holds a launch keeps its tab from coming back, without stopping a chat the box has not made", () => {
	expect(
		closeHeldCloudLaunch(
			chatPane({
				terminalId: "held-terminal",
				sessionId: "launched",
				launchSessionId: "launched",
			}),
		),
	).toBe(true);
	expect(isChatTerminalIgnored("held-terminal")).toBe(true);
});

test("closing any other chat pane is left to the normal stop and undo", () => {
	expect(
		closeHeldCloudLaunch(
			chatPane({ terminalId: "own-terminal", sessionId: "started-here" }),
		),
	).toBe(false);
	expect(isChatTerminalIgnored("own-terminal")).toBe(false);
});
