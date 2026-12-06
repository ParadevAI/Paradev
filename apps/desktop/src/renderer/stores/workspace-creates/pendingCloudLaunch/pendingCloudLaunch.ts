import {
	createWorkspaceStore,
	type Pane,
	type WorkspaceState,
} from "@superset/panes";
import type {
	CloudAgentLaunchDescriptor,
	CloudAgentLaunchSurface,
} from "@superset/shared/cloud-agent-launch";
import { HOST_AGENT_PRESETS } from "@superset/shared/host-agent-presets";
import {
	type ChatPaneData,
	type PaneViewerData,
	PENDING_CLOUD_LAUNCH_PANE_KIND,
	type PendingCloudLaunchPaneData,
	type TerminalPaneData,
} from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/types";
import {
	agentPaneClaims,
	isClaimed,
} from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/utils/agentPaneClaims";
import type { AppCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider/collections";
import { writeWorkspacePaneLayout } from "../writeWorkspacePaneLayout";

export function pendingCloudLaunchPane(
	layout: WorkspaceState<PaneViewerData> | undefined,
): Pane<PendingCloudLaunchPaneData> | null {
	for (const tab of layout?.tabs ?? []) {
		for (const pane of Object.values(tab.panes)) {
			if (pane.kind === PENDING_CLOUD_LAUNCH_PANE_KIND) {
				return pane as Pane<PendingCloudLaunchPaneData>;
			}
		}
	}
	return null;
}

export function cloudLaunchAgentLabel(agentId: string): string {
	return (
		HOST_AGENT_PRESETS.find((preset) => preset.presetId === agentId)?.label ??
		agentId
	);
}

export function pendingLaunchSurface(
	data: PendingCloudLaunchPaneData,
): CloudAgentLaunchSurface {
	return data.surface ?? "chat";
}

export interface PendingCloudLaunchContext {
	prompt?: string;
	modelId?: string | null;
	effortId?: string | null;
	modeId?: string | null;
}

const EMPTY_LAYOUT: WorkspaceState<PaneViewerData> = {
	version: 1,
	tabs: [],
	activeTabId: null,
};

/**
 * The one rule for opening a launch's waiting pane, whoever learned of the
 * launch: a new tab, unless a pane in any of the workspace's pane areas
 * already claims its terminal id. Null
 * when there is nothing to add.
 */
export function withPendingCloudLaunch(
	layout: WorkspaceState<PaneViewerData>,
	launch: CloudAgentLaunchDescriptor | null | undefined,
	{ prompt, modelId, effortId, modeId }: PendingCloudLaunchContext = {},
	otherLayouts: readonly WorkspaceState<PaneViewerData>[] = [],
): WorkspaceState<PaneViewerData> | null {
	const terminalId = launch?.terminalId;
	if (!launch || !terminalId) return null;
	if (
		isClaimed(agentPaneClaims([layout, ...otherLayouts]), {
			terminalIds: [terminalId],
		})
	) {
		return null;
	}
	const store = createWorkspaceStore<PaneViewerData>({ initialState: layout });
	store.getState().addTab({
		panes: [
			{
				kind: PENDING_CLOUD_LAUNCH_PANE_KIND,
				...(launch.surface === "terminal"
					? { titleOverride: cloudLaunchAgentLabel(launch.agent) }
					: {}),
				data: {
					draftId: crypto.randomUUID(),
					agentId: launch.agent,
					surface: launch.surface,
					terminalId,
					...(prompt ? { launchPrompt: prompt } : {}),
					...(modelId ? { chatModelId: modelId } : {}),
					...(effortId ? { chatEffortId: effortId } : {}),
					...(modeId ? { chatModeId: modeId } : {}),
				} satisfies PendingCloudLaunchPaneData,
			},
		],
	});
	const { version, tabs, activeTabId } = store.getState();
	return { version, tabs, activeTabId };
}

export function seedPendingCloudLaunch({
	collections,
	workspaceId,
	launch,
	...context
}: PendingCloudLaunchContext & {
	collections: AppCollections;
	workspaceId: string;
	launch: CloudAgentLaunchDescriptor | null | undefined;
}): void {
	const row = collections.workspaceLocalState.get(workspaceId);
	const rightPaneLayout = row?.rightPaneLayout as
		| WorkspaceState<PaneViewerData>
		| undefined;
	const next = withPendingCloudLaunch(
		(row?.paneLayout as WorkspaceState<PaneViewerData> | undefined) ??
			EMPTY_LAYOUT,
		launch,
		context,
		rightPaneLayout ? [rightPaneLayout] : [],
	);
	if (!next) return;
	if (!row) {
		writeWorkspacePaneLayout(
			collections,
			{ id: workspaceId, projectId: null },
			[],
			[],
		);
	}
	collections.workspaceLocalState.update(workspaceId, (draft) => {
		draft.paneLayout = next;
	});
}

export function setPendingLaunchSurface(
	collections: AppCollections,
	workspaceId: string,
	surface: CloudAgentLaunchSurface,
): void {
	if (!collections.workspaceLocalState.has(workspaceId)) return;
	collections.workspaceLocalState.update(workspaceId, (draft) => {
		const pane = pendingCloudLaunchPane(
			draft.paneLayout as WorkspaceState<PaneViewerData>,
		);
		if (pane) pane.data.surface = surface;
	});
}

function convertPendingPane(
	state: WorkspaceState<PaneViewerData>,
	paneId: string,
	toData: (data: PendingCloudLaunchPaneData) => ChatPaneData,
): WorkspaceState<PaneViewerData> {
	return {
		...state,
		tabs: state.tabs.map((tab) => {
			const pane = tab.panes[paneId];
			if (pane?.kind !== PENDING_CLOUD_LAUNCH_PANE_KIND) return tab;
			const { titleOverride: _waitingTitle, ...rest } = pane;
			return {
				...tab,
				panes: {
					...tab.panes,
					[paneId]: {
						...rest,
						kind: "chat-v3",
						data: toData(pane.data as PendingCloudLaunchPaneData),
					},
				},
			};
		}),
	};
}

function carriedOver(data: PendingCloudLaunchPaneData) {
	return {
		draftId: data.draftId,
		...(data.queuedPrompts ? { queuedPrompts: data.queuedPrompts } : {}),
		...(data.chatModelId ? { chatModelId: data.chatModelId } : {}),
		...(data.chatEffortId ? { chatEffortId: data.chatEffortId } : {}),
		...(data.chatModeId ? { chatModeId: data.chatModeId } : {}),
	};
}

export function attachCloudChatSession(
	state: WorkspaceState<PaneViewerData>,
	paneId: string,
	session: {
		sessionId: string;
		terminalId: string | null;
		harnessSessionId: string | null;
		title: string | null;
	},
): WorkspaceState<PaneViewerData> {
	return convertPendingPane(state, paneId, (data) => ({
		terminalId: session.terminalId ?? session.sessionId,
		sessionId: session.sessionId,
		agent: {
			id: data.agentId,
			...(session.harnessSessionId
				? { sessionId: session.harnessSessionId }
				: {}),
		},
		...carriedOver(data),
		...(data.launchPrompt ? { launchPrompt: data.launchPrompt } : {}),
		...(session.title ? { chatTitle: session.title } : {}),
	}));
}

export function attachCloudTerminal(
	state: WorkspaceState<PaneViewerData>,
	paneId: string,
	terminalId: string,
): WorkspaceState<PaneViewerData> {
	return {
		...state,
		tabs: state.tabs.map((tab) => {
			const pane = tab.panes[paneId];
			if (pane?.kind !== PENDING_CLOUD_LAUNCH_PANE_KIND) return tab;
			const { titleOverride: _waitingTitle, ...rest } = pane;
			return {
				...tab,
				panes: {
					...tab.panes,
					[paneId]: {
						...rest,
						kind: "terminal",
						data: { terminalId } satisfies TerminalPaneData,
					},
				},
			};
		}),
	};
}

export function releasePendingCloudChat(
	state: WorkspaceState<PaneViewerData>,
	paneId: string,
): WorkspaceState<PaneViewerData> {
	return convertPendingPane(state, paneId, (data) => ({
		terminalId: crypto.randomUUID(),
		sessionId: null,
		agent: { id: data.agentId },
		...carriedOver(data),
	}));
}
