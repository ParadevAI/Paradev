import { describe, expect, test } from "bun:test";
import { describeCommits } from "./describeCommits";

describe("describeCommits", () => {
	test("lists the commits oldest first", () => {
		expect(
			describeCommits([{ message: "Add tests" }, { message: "Add search" }]),
		).toBe("- Add search\n- Add tests");
	});

	test("leaves a single commit to the title", () => {
		expect(describeCommits([{ message: "Add search" }])).toBe("");
	});
});
