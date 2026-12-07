import { expect, test } from "bun:test";
import { createWorkspaceStore, type WorkspaceState } from "@superset/panes";
import type { PendingCloudAgentLaunch } from "@superset/shared/cloud-agent-launch";
import type { PaneViewerData } from "../../../../types";
import { ignoreChatTerminal } from "../../../../utils/closedChatSessions";
import { seedHostPendingLaunch } from "./seedHostPendingLaunch";

function onlyPane(store: { getState: () => WorkspaceState<PaneViewerData> }) {
	return Object.values(store.getState().tabs[0]?.panes ?? {})[0];
}

function launchOn(terminalId: string): PendingCloudAgentLaunch {
	return {
		agent: "claude",
		surface: "terminal",
		promptHash: "hash",
		terminalId,
		prompt: "fix the login bug",
	};
}

test("the box's launch opens one waiting pane that shows its prompt", () => {
	const store = createWorkspaceStore<PaneViewerData>();
	const launch = launchOn("external-terminal");
	seedHostPendingLaunch(store, [], launch);
	seedHostPendingLaunch(store, [], launch);
	expect(store.getState().tabs).toHaveLength(1);
	expect(onlyPane(store)?.data).toMatchObject({
		terminalId: "external-terminal",
		launchPrompt: "fix the login bug",
	});
});

test("a waiting pane the user closed does not come back when the host answers", () => {
	const store = createWorkspaceStore<PaneViewerData>();
	const launch = launchOn("closed-terminal");
	seedHostPendingLaunch(store, [], launch);
	const tab = store.getState().tabs[0];
	const pane = onlyPane(store);
	if (!tab || !pane) throw new Error("expected a waiting pane");
	store
		.getState()
		.closePane({ tabId: tab.id, paneId: pane.id, intent: "remove" });
	ignoreChatTerminal("closed-terminal");
	seedHostPendingLaunch(store, [], launch);
	expect(store.getState().tabs).toHaveLength(0);
});

test("a waiting pane moved to another pane area still claims its launch", () => {
	const center = createWorkspaceStore<PaneViewerData>();
	const right = createWorkspaceStore<PaneViewerData>();
	const launch = launchOn("moved-terminal");
	seedHostPendingLaunch(right, [], launch);
	seedHostPendingLaunch(center, [right], launch);
	expect(center.getState().tabs).toHaveLength(0);
	expect(onlyPane(right)).toBeDefined();
});

test("a chat the box reports carries no session id, so it opens nothing and the reconciler opens the chat", () => {
	const store = createWorkspaceStore<PaneViewerData>();
	seedHostPendingLaunch(store, [], {
		...launchOn("host-chat"),
		surface: "chat",
	});
	expect(store.getState().tabs).toHaveLength(0);
});
