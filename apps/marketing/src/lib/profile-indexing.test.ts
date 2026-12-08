import { expect, test } from "bun:test";
import {
	INDEXED_PROFILE_MAX_RANK,
	indexedProfileHandles,
	isIndexedProfile,
	profileRobots,
} from "./profile-indexing";

test("indexes profiles up to the rank cutoff", () => {
	expect(isIndexedProfile(1)).toBe(true);
	expect(isIndexedProfile(INDEXED_PROFILE_MAX_RANK)).toBe(true);
	expect(profileRobots(INDEXED_PROFILE_MAX_RANK)).toBeUndefined();
});

test("sends noindex, follow below the rank cutoff", () => {
	for (const rank of [0, INDEXED_PROFILE_MAX_RANK + 1, 3600]) {
		expect(isIndexedProfile(rank)).toBe(false);
		expect(profileRobots(rank)).toEqual({ index: false, follow: true });
	}
});

test("ranks tied profiles together, as the profile page does", () => {
	const rows = Array.from(
		{ length: INDEXED_PROFILE_MAX_RANK + 2 },
		(_, index) => ({
			handle: `engineer-${index + 1}`,
			tokens: String(index < INDEXED_PROFILE_MAX_RANK - 1 ? 10_000 - index : 5),
		}),
	);
	expect(indexedProfileHandles(rows)).toHaveLength(
		INDEXED_PROFILE_MAX_RANK + 2,
	);
	expect(
		indexedProfileHandles([...rows, { handle: "behind", tokens: "4" }]),
	).not.toContain("behind");
});
