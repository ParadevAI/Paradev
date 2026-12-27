const startedAt = new Map<string, number>();

/** The press that opens a workspace: its screen's load starts there. */
export function noteChatOpen(workspaceId: string, pressedAt: number): void {
	startedAt.set(workspaceId, pressedAt);
}

/** When the open of this workspace started, once; null when no press noted it. */
export function takeChatOpen(workspaceId: string): number | null {
	const at = startedAt.get(workspaceId) ?? null;
	startedAt.delete(workspaceId);
	return at;
}
