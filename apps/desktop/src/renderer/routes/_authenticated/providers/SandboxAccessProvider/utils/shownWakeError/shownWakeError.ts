/** A wake with no data clears its error when it fetches again; the banner keeps it. */
export function shownWakeError(
	shown: unknown,
	error: unknown,
	isFetching: boolean,
): unknown {
	if (error) return error;
	return isFetching ? shown : null;
}
