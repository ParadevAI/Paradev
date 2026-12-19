import type { TokenSplit } from "@superset/trpc/leaderboard-types";

export function cacheReadShare(
	split: Pick<
		TokenSplit,
		"uncachedInput" | "cachedInput" | "cacheWrite5m" | "cacheWrite1h"
	>,
): number {
	const cached = Number(split.cachedInput);
	const input =
		Number(split.uncachedInput) +
		cached +
		Number(split.cacheWrite5m) +
		Number(split.cacheWrite1h);
	return input > 0 ? cached / input : 0;
}
