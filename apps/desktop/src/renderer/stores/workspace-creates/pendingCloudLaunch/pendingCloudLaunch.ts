import {
	type CreatePaneInput,
	createWorkspaceStore,
	type WorkspaceState,
} from "@superset/panes";
import type { CloudAgentLaunchDescriptor } from "@superset/shared/cloud-agent-launch";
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
	isAgentPane,
	isClaimed,
} from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/utils/agentPaneClaims";
import type { AppCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider/collections";
import { writeWorkspacePaneLayout } from "../writeWorkspacePaneLayout";

export function cloudLaunchAgentLabel(agentId: string): string {
	return (
		HOST_AGENT_PRESETS.find((preset) => preset.presetId === agentId)?.label ??
		agentId
	);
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

export type CloudLaunch = Pick<
	CloudAgentLaunchDescriptor,
	"agent" | "surface" | "terminalId"
> & { sessionId?: string };

/**
 * The one rule for opening a launch's pane, whoever learned of the launch: a
 * new tab, unless a pane in any of the workspace's pane areas already claims
 * its terminal or session. A chat opens only when its session id is known.
 */
export function withPendingCloudLaunch(
	layout: WorkspaceState<PaneViewerData>,
	launch: CloudLaunch | null | undefined,
	context: PendingCloudLaunchContext = {},
	otherLayouts: readonly WorkspaceState<PaneViewerData>[] = [],
): WorkspaceState<PaneViewerData> | null {
	const pane = launch && cloudLaunchPane(launch, context);
	if (!launch?.terminalId || !pane) return null;
	if (
		isClaimed(agentPaneClaims([layout, ...otherLayouts]), {
			terminalIds: [launch.terminalId],
			sessionIds: [launch.sessionId],
		})
	) {
		return null;
	}
	const store = createWorkspaceStore<PaneViewerData>({ initialState: layout });
	store.getState().addTab({ panes: [pane] });
	const { version, tabs, activeTabId } = store.getState();
	return { version, tabs, activeTabId };
}

function cloudLaunchPane(
	{ agent, surface, terminalId, sessionId }: CloudLaunch,
	{ prompt, modelId, effortId, modeId }: PendingCloudLaunchContext,
): CreatePaneInput<PaneViewerData> | null {
	if (!terminalId) return null;
	const launchPrompt = prompt ? { launchPrompt: prompt } : {};
	if (surface === "chat") {
		if (!sessionId) return null;
		return {
			kind: "chat-v3",
			data: {
				terminalId,
				sessionId,
				launchSessionId: sessionId,
				agent: { id: agent },
				...launchPrompt,
				...(modelId ? { chatModelId: modelId } : {}),
				...(effortId ? { chatEffortId: effortId } : {}),
				...(modeId ? { chatModeId: modeId } : {}),
			} satisfies ChatPaneData,
		};
	}
	return {
		kind: PENDING_CLOUD_LAUNCH_PANE_KIND,
		titleOverride: cloudLaunchAgentLabel(agent),
		data: {
			draftId: crypto.randomUUID(),
			agentId: agent,
			terminalId,
			...launchPrompt,
		} satisfies PendingCloudLaunchPaneData,
	};
}

export function seedPendingCloudLaunch({
	collections,
	workspaceId,
	launch,
	...context
}: PendingCloudLaunchContext & {
	collections: AppCollections;
	workspaceId: string;
	launch: CloudLaunch | null | undefined;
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

export function isCloudLaunchHeld(data: ChatPaneData): boolean {
	return !!data.launchSessionId && data.launchSessionId === data.sessionId;
}

export function holdsCloudLaunch(
	layout: WorkspaceState<PaneViewerData> | undefined,
): boolean {
	return !!layout?.tabs.some((tab) =>
		Object.values(tab.panes).some(
			(pane) =>
				pane.kind === PENDING_CLOUD_LAUNCH_PANE_KIND ||
				(pane.kind === "chat-v3" &&
					isCloudLaunchHeld(pane.data as ChatPaneData)),
		),
	);
}

export function attachCloudLaunch(
	state: WorkspaceState<PaneViewerData>,
	paneId: string,
	terminalId: string,
	chat?: { sessionId: string; agentId: string },
): WorkspaceState<PaneViewerData> {
	return {
		...state,
		tabs: state.tabs.map((tab) => {
			const pane = tab.panes[paneId];
			if (!pane || !isAgentPane(pane)) return tab;
			const { titleOverride: _waitingTitle, ...rest } = pane;
			return {
				...tab,
				panes: {
					...tab.panes,
					[paneId]: chat
						? {
								...rest,
								kind: "chat-v3",
								data: {
									terminalId,
									sessionId: chat.sessionId,
									agent: { id: chat.agentId },
								} satisfies ChatPaneData,
							}
						: {
								...rest,
								kind: "terminal",
								data: { terminalId } satisfies TerminalPaneData,
							},
				},
			};
		}),
	};
}
