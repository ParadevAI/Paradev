import { describe, expect, test } from "bun:test";
import { firstThisSession } from "./firstThisSession";

describe("firstThisSession", () => {
	test("is true once per key for the life of the app", () => {
		expect(firstThisSession("org-a:github")).toBe(true);
		expect(firstThisSession("org-a:github")).toBe(false);
		expect(firstThisSession("org-b:github")).toBe(true);
	});
});
