/** The newest page read for this screen, or still being read, stands in for the chat's first events read. */
export function reusesNewestPage(
	state: { fetchStatus: string; dataUpdatedAt: number } | undefined,
	openedAt: number,
): boolean {
	if (!state) return false;
	return state.fetchStatus === "fetching" || state.dataUpdatedAt >= openedAt;
}
