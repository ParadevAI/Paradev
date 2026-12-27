import { describe, expect, test } from "bun:test";
import {
	firstUnlistedVersion,
	mergeManifestVersions,
} from "./manifest-versions";

const entry = (key: string) => ({ key, contentType: "text/html" });

describe("manifest versions", () => {
	test("reads from the first version the stored manifest lacks", () => {
		const listed = { "1": entry("a"), "3": entry("c") };
		expect(firstUnlistedVersion([1, 2, 3, 4], listed)).toBe(2);
		expect(firstUnlistedVersion([1, 3], listed)).toBeNull();
		expect(firstUnlistedVersion([1, 3], {})).toBe(1);
	});

	test("keeps every version in the database, from the stored manifest or freshly loaded", () => {
		const merged = mergeManifestVersions({
			versions: [1, 2, 3],
			listed: { "1": entry("a"), "2": entry("stale"), "9": entry("gone") },
			loaded: { "2": entry("b"), "3": entry("c") },
		});
		expect(merged).toEqual({
			"1": entry("a"),
			"2": entry("b"),
			"3": entry("c"),
		});
	});
});
