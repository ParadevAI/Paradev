import { expect, test } from "bun:test";
import {
	INDEXED_PROFILE_MAX_RANK,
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
