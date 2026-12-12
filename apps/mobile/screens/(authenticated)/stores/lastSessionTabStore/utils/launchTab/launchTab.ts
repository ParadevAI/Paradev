import {
	type RememberedTabs,
	rememberTab,
	type SessionTabKind,
} from "../rememberTab";

/** What a launch needs to start its chat again after the app was closed mid-start. */
export interface StoredLaunch {
	launchId: string;
	commandId: string;
	harness: string;
	agentConfigId: string | undefined;
	modelId: string | undefined;
	modelLabel: string | null;
	effortLabel: string | null;
	startedAt: number;
}

export interface LaunchTabs extends RememberedTabs {
	/** Workspace → the launch saved as its tab while the chat starts. */
	launchByWorkspace: Record<string, StoredLaunch>;
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
	const { [key]: _, ...rest } = record;
	return rest;
}

function launchesOf(
	launchByWorkspace: Record<string, StoredLaunch>,
	tabs: RememberedTabs,
	workspaceId: string,
): Record<string, StoredLaunch> {
	return Object.fromEntries(
		Object.entries(launchByWorkspace).filter(
			([workspace, launch]) =>
				workspace !== workspaceId &&
				tabs.tabByWorkspace[workspace] === launch.launchId,
		),
	);
}

export function rememberSession(
	state: LaunchTabs,
	workspaceId: string,
	terminalId: string,
	kind: SessionTabKind | null,
	maxWorkspaces: number,
): LaunchTabs {
	const tabs = rememberTab(state, workspaceId, terminalId, kind, maxWorkspaces);
	return {
		...tabs,
		launchByWorkspace: launchesOf(state.launchByWorkspace, tabs, workspaceId),
	};
}

/** A new chat is the workspace's tab from the moment it opens, as on desktop, before its chat has an id. */
export function rememberLaunch(
	state: LaunchTabs,
	workspaceId: string,
	launch: StoredLaunch,
	maxWorkspaces: number,
): LaunchTabs {
	const tabs = rememberSession(
		state,
		workspaceId,
		launch.launchId,
		"chat",
		maxWorkspaces,
	);
	return {
		...tabs,
		launchByWorkspace: { ...tabs.launchByWorkspace, [workspaceId]: launch },
	};
}

/** The launch's chat started as `sessionId`, or never started (null). A tab saved since is kept. */
export function settleLaunch(
	state: LaunchTabs,
	workspaceId: string,
	launchId: string,
	sessionId: string | null,
): LaunchTabs {
	if (state.launchByWorkspace[workspaceId]?.launchId !== launchId) return state;
	const launchByWorkspace = without(state.launchByWorkspace, workspaceId);
	if (sessionId) {
		return {
			...state,
			tabByWorkspace: { ...state.tabByWorkspace, [workspaceId]: sessionId },
			launchByWorkspace,
		};
	}
	return {
		tabByWorkspace: without(state.tabByWorkspace, workspaceId),
		kindByWorkspace: without(state.kindByWorkspace, workspaceId),
		launchByWorkspace,
	};
}

/** The tab to open: a launch id names no session until its chat starts. */
export function savedTab(
	state: LaunchTabs,
	workspaceId: string,
): { terminalId: string; kind: SessionTabKind | undefined } | null {
	const terminalId = state.tabByWorkspace[workspaceId];
	if (
		!terminalId ||
		state.launchByWorkspace[workspaceId]?.launchId === terminalId
	)
		return null;
	return { terminalId, kind: state.kindByWorkspace[workspaceId] };
}

/** Before version 1 a launch was saved as a bare id, which cannot start again: drop it and its tab, as a failed launch. */
export function withoutBareLaunches(
	state: RememberedTabs & { launchByWorkspace?: Record<string, string> },
): LaunchTabs {
	let tabs: RememberedTabs = state;
	for (const [workspaceId, launchId] of Object.entries(
		state.launchByWorkspace ?? {},
	)) {
		if (tabs.tabByWorkspace[workspaceId] !== launchId) continue;
		tabs = {
			tabByWorkspace: without(tabs.tabByWorkspace, workspaceId),
			kindByWorkspace: without(tabs.kindByWorkspace, workspaceId),
		};
	}
	return { ...tabs, launchByWorkspace: {} };
}
