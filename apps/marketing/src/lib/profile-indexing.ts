import type { Metadata } from "next";

export const INDEXED_PROFILE_MAX_RANK = 500;

export function isIndexedProfile(rank: number): boolean {
	return rank >= 1 && rank <= INDEXED_PROFILE_MAX_RANK;
}

export function profileRobots(rank: number): Metadata["robots"] {
	return isIndexedProfile(rank) ? undefined : { index: false, follow: true };
}

/** Handles whose page rank, 1 + profiles with strictly more tokens, passes the cutoff. */
export function indexedProfileHandles(
	rows: readonly { handle: string; tokens: string }[],
): string[] {
	const descending = rows
		.map((row) => BigInt(row.tokens))
		.sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
	const rankOf = new Map<bigint, number>();
	descending.forEach((tokens, index) => {
		if (!rankOf.has(tokens)) rankOf.set(tokens, index + 1);
	});
	return rows
		.filter((row) => isIndexedProfile(rankOf.get(BigInt(row.tokens)) ?? 0))
		.map((row) => row.handle);
}
