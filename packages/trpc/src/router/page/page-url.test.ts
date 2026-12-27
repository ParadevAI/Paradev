import { describe, expect, test } from "bun:test";
import { pageUrlOn } from "./page-url";

describe("pageUrlOn", () => {
	test("a page published through the legacy host links to paradev.com", () => {
		expect(pageUrlOn("https://app.superset.sh/", "plan-abc")).toBe(
			"https://app.paradev.com/page/plan-abc",
		);
	});

	test("any other deployment links to its own web app", () => {
		expect(pageUrlOn("https://app.stage.paradev.com", "plan-abc")).toBe(
			"https://app.stage.paradev.com/page/plan-abc",
		);
	});
});
