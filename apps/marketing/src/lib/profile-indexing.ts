import type { Metadata } from "next";

export const INDEXED_PROFILE_MAX_RANK = 500;

export function isIndexedProfile(rank: number): boolean {
	return rank >= 1 && rank <= INDEXED_PROFILE_MAX_RANK;
}

export function profileRobots(rank: number): Metadata["robots"] {
	return isIndexedProfile(rank) ? undefined : { index: false, follow: true };
}
