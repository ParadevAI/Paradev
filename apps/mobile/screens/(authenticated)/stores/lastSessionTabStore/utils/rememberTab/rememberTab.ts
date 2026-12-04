export type SessionTabKind = "chat" | "terminal";

export interface RememberedTabs {
	tabByWorkspace: Record<string, string>;
	kindByWorkspace: Record<string, SessionTabKind>;
}

/**
 * Re-inserted rather than assigned in place, so key order stays
 * least-recently-opened first (JSON round-trips it) and the eviction drops a
 * workspace this device stopped opening rather than whichever one it reaches.
 * A kind only describes the tab it was seen with: a new tab of unknown kind
 * drops it.
 */
export function rememberTab(
	state: RememberedTabs,
	workspaceId: string,
	terminalId: string,
	kind: SessionTabKind | null,
	maxWorkspaces: number,
): RememberedTabs {
	const { [workspaceId]: previousTab, ...tabs } = state.tabByWorkspace;
	const { [workspaceId]: previousKind, ...kinds } = state.kindByWorkspace;
	const kept = kind ?? (previousTab === terminalId ? previousKind : undefined);
	const tabByWorkspace = { ...tabs, [workspaceId]: terminalId };
	const kindByWorkspace = kept ? { ...kinds, [workspaceId]: kept } : kinds;
	for (const stale of Object.keys(tabByWorkspace).slice(0, -maxWorkspaces)) {
		delete tabByWorkspace[stale];
		delete kindByWorkspace[stale];
	}
	return { tabByWorkspace, kindByWorkspace };
}
