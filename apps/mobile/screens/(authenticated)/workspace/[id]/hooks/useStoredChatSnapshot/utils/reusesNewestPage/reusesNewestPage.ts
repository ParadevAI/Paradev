/** The newest page read for this screen, or still being read, stands in for the chat's first events read. */
export function reusesNewestPage(
	state: { fetchStatus: string; dataUpdatedAt: number } | undefined,
	openedAt: number,
): boolean {
	if (!state) return false;
	return state.fetchStatus === "fetching" || state.dataUpdatedAt >= openedAt;
}

/** The newest page, only when it is this chat's: the API may name another chat than the list's first. */
export function newestPageFor<Page extends { chatSessionId: string }>(
	newest: Page | null,
	chatSessionId: string,
): Page | null {
	return newest?.chatSessionId === chatSessionId ? newest : null;
}
