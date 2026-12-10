import { expect, test } from "bun:test";
import { neverLoaded } from "./neverLoaded";

test("a query stays failed through its retries until it has data", () => {
	expect(neverLoaded({ data: undefined, errorUpdateCount: 0 })).toBe(false);
	expect(neverLoaded({ data: undefined, errorUpdateCount: 1 })).toBe(true);
	expect(neverLoaded({ data: { url: "u" }, errorUpdateCount: 1 })).toBe(false);
});
