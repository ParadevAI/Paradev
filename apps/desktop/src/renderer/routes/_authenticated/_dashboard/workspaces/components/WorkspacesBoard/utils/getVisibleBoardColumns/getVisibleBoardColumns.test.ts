import { describe, expect, test } from "bun:test";
import { getVisibleBoardColumns } from "./getVisibleBoardColumns";

describe("getVisibleBoardColumns", () => {
	test("shows the live columns and hides an empty Merged", () => {
		expect(getVisibleBoardColumns(() => 0, [])).toEqual([
			"idle",
			"working",
			"attention",
			"finished",
			"review",
		]);
	});

	test("shows Merged once a workspace with a merged pull request is in it", () => {
		expect(
			getVisibleBoardColumns((column) => (column === "merged" ? 1 : 0), []),
		).toContain("merged");
	});

	test("shows only the columns of the status filter, in board order", () => {
		expect(getVisibleBoardColumns(() => 0, ["finished", "attention"])).toEqual([
			"attention",
			"finished",
		]);
	});
});
