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

export function holdsPendingPrompts({
	shown,
	row,
}: {
	shown: boolean;
	row: { chat?: { live: boolean } } | undefined;
}): boolean {
	return !shown || !row || row.chat?.live === false;
}

/** Keeps the stored chat while the live one names the same session on the same host, so storing it settles. */
export function nextLastChat<T extends { sessionId: string; hostUrl: string }>(
	last: T | null,
	live: T,
): T {
	return last?.sessionId === live.sessionId && last.hostUrl === live.hostUrl
		? last
		: live;
}
