import { describe, expect, test } from "bun:test";
import { parseDeepLinkPath } from "renderer/lib/parseDeepLinkPath";
import { isTrueSearchParam } from "./isTrueSearchParam";

describe("isTrueSearchParam", () => {
	test("accepts true from in-app navigation", () => {
		expect(isTrueSearchParam(true)).toBe(true);
	});

	test("accepts true from a deep link", () => {
		const { search } = parseDeepLinkPath("/new-workspace?host=h1&session=true");
		expect(isTrueSearchParam(search.session)).toBe(true);
	});

	test("rejects every other value", () => {
		for (const value of [undefined, null, false, "false", "", "1", 1]) {
			expect(isTrueSearchParam(value)).toBe(false);
		}
	});
});
