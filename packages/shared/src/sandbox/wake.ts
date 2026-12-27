/** Re-mint with time to spare; a ticket lasts hours, so this is rare. */
const REFRESH_AT = 0.8;
export const ACCESS_RETRY_MS = 30_000;
// Every ready cloud workspace has one of these queries, so a failure that
// repeats (a refusal, a sandbox provider that won't answer) polls the API per
// workspace. Back off; the cap still picks up a grant or a recovery.
export const MAX_ERROR_RETRY_MS = 10 * 60 * 1000;

interface AccessQueryState {
	data?: { expiresAt: number };
	error?: unknown;
	consecutiveFailures?: number;
}

export function accessRefetchInterval(
	state: AccessQueryState,
	now = Date.now(),
): number {
	if (state.error) {
		const failures = Math.max(1, state.consecutiveFailures ?? 1);
		return Math.min(ACCESS_RETRY_MS * 2 ** (failures - 1), MAX_ERROR_RETRY_MS);
	}
	const expiresAt = state.data?.expiresAt;
	if (!expiresAt) return ACCESS_RETRY_MS;
	return Math.max(ACCESS_RETRY_MS, (expiresAt - now) * REFRESH_AT);
}

export function wakeRefetchInterval(
	state: AccessQueryState,
	keepaliveMs: number,
): number {
	return state.error ? accessRefetchInterval(state) : keepaliveMs;
}

/**
 * react-query's errorUpdateCount never resets on success, so remember it at
 * each success and count only the failures since. One entry per access query.
 * A query with no data clears its error when a fetch starts, so a missing
 * error is not a success.
 */
export function createFailureStreak(): (
	queryHash: string,
	state: { status: string; errorUpdateCount: number },
) => number {
	const countAtSuccess = new Map<string, number>();
	return (queryHash, state) => {
		if (state.status === "success") {
			countAtSuccess.set(queryHash, state.errorUpdateCount);
		}
		return state.errorUpdateCount - (countAtSuccess.get(queryHash) ?? 0);
	};
}

/** A wake with no data clears its error when it fetches again; the banner keeps it. */
export function shownWakeError(
	shown: unknown,
	error: unknown,
	isFetching: boolean,
): unknown {
	if (error) return error;
	return isFetching ? shown : null;
}
