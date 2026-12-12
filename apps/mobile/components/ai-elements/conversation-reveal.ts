/** The list stays hidden while its rows measure: shown once it has not grown for this long. */
export const REVEAL_QUIET_MS = 80;
/** A list that keeps growing is shown anyway after this long. */
export const REVEAL_MAX_HIDDEN_MS = 600;

export function revealDelay({
	now,
	firstLayoutAt,
}: {
	now: number;
	firstLayoutAt: number;
}): number {
	return Math.max(
		0,
		Math.min(REVEAL_QUIET_MS, firstLayoutAt + REVEAL_MAX_HIDDEN_MS - now),
	);
}
