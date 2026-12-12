import {
	type RememberedTabs,
	rememberTab,
	type SessionTabKind,
} from "../rememberTab";

export interface LaunchTabs extends RememberedTabs {
	/** Workspace → the launch id saved as its tab while the chat starts. */
	launchByWorkspace: Record<string, string>;
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
	const { [key]: _, ...rest } = record;
	return rest;
}

function launchesOf(
	launchByWorkspace: Record<string, string>,
	tabs: RememberedTabs,
	workspaceId: string,
): Record<string, string> {
	return Object.fromEntries(
		Object.entries(launchByWorkspace).filter(
			([workspace, launchId]) =>
				workspace !== workspaceId &&
				tabs.tabByWorkspace[workspace] === launchId,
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
	launchId: string,
	maxWorkspaces: number,
): LaunchTabs {
	const tabs = rememberSession(
		state,
		workspaceId,
		launchId,
		"chat",
		maxWorkspaces,
	);
	return {
		...tabs,
		launchByWorkspace: { ...tabs.launchByWorkspace, [workspaceId]: launchId },
	};
}

/** The launch's chat started as `sessionId`, or never started (null). A tab saved since is kept. */
export function settleLaunch(
	state: LaunchTabs,
	workspaceId: string,
	launchId: string,
	sessionId: string | null,
): LaunchTabs {
	if (state.launchByWorkspace[workspaceId] !== launchId) return state;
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
	if (!terminalId || state.launchByWorkspace[workspaceId] === terminalId)
		return null;
	return { terminalId, kind: state.kindByWorkspace[workspaceId] };
}
