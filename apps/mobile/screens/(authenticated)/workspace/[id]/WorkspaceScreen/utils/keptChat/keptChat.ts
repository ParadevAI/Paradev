export function keptChat<T extends { sessionId: string }>({
	live,
	last,
	activeSessionId,
	sessionGone,
}: {
	live: T | null;
	last: T | null;
	activeSessionId: string | null;
	sessionGone: boolean;
}): T | null {
	if (live) return live;
	if (!last || last.sessionId !== activeSessionId || sessionGone) return null;
	return last;
}
