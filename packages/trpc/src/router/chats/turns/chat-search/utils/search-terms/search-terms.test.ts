import { expect, test } from "bun:test";
import { prefixQuery, searchTerms } from "./search-terms";

test("each word becomes its letter and digit parts, lowercased, without repeats or one-letter parts", () => {
	expect(searchTerms("  Lisbon offsite, lisbon! a ABC-123 ").words).toEqual([
		["lisbon"],
		["offsite"],
		["abc", "123"],
	]);
});

test("at most eight words are used", () => {
	expect(
		searchTerms("one two three four five six seven eight nine").words,
	).toHaveLength(8);
});

test("a word's parts are matched as prefixes, all of them", () => {
	expect(prefixQuery(["abc", "123"])).toBe("'abc':* & '123':*");
});
