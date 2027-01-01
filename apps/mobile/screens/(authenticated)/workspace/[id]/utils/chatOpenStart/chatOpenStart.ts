/** One moment on two clocks: `at` compares with cache times, `mark` is monotonic and measures durations. */
export interface ChatOpenMoment {
	at: number;
	mark: number;
}

const startedAt = new Map<string, ChatOpenMoment>();

/** The press that opens a workspace: its screen's load starts there. */
export function noteChatOpen(workspaceId: string, pressedAt: number): void {
	startedAt.set(workspaceId, { at: pressedAt, mark: performance.now() });
}

/** When the open of this workspace started, once; null when no press noted it. */
export function takeChatOpen(workspaceId: string): ChatOpenMoment | null {
	const start = startedAt.get(workspaceId) ?? null;
	startedAt.delete(workspaceId);
	return start;
}
