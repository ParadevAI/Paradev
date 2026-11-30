import { describe, expect, it } from "bun:test";
import { splitPreview } from "./splitPreview";

describe("splitPreview", () => {
	it("splits around the hit and drops the indentation", () => {
		expect(splitPreview("\t  const timeout = 5;", "timeout")).toEqual({
			before: "const ",
			match: "timeout",
			after: " = 5;",
		});
	});

	it("keeps the line's own casing for a case-insensitive hit", () => {
		expect(splitPreview("export const Timeout = 5;", "timeout").match).toBe(
			"Timeout",
		);
	});

	it("keeps the offsets when lowercasing would change the line's length", () => {
		expect(splitPreview("\u0130 timeout = 5;", "timeout")).toEqual({
			before: "\u0130 ",
			match: "timeout",
			after: " = 5;",
		});
	});

	it("treats a query's regex characters as literal", () => {
		expect(splitPreview("if (a(b) return;", "a(b").match).toBe("a(b");
	});

	it("highlights nothing when the query is not on the line", () => {
		expect(splitPreview("a line", "absent")).toEqual({
			before: "a line",
			match: "",
			after: "",
		});
	});

	it("highlights nothing for a blank query", () => {
		expect(splitPreview("a line", "   ")).toEqual({
			before: "a line",
			match: "",
			after: "",
		});
	});
});
