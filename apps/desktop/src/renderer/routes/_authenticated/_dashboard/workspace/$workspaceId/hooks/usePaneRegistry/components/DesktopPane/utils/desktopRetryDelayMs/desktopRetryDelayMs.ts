const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 10_000;

export function desktopRetryDelayMs(
	status: string,
	hostOpen: boolean,
	retries: number,
): number | null {
	if (!hostOpen || (status !== "error" && status !== "unavailable"))
		return null;
	return Math.min(FIRST_RETRY_MS * 2 ** retries, MAX_RETRY_MS);
}
