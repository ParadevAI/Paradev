import { describe, expect, it } from "bun:test";
import { compileWaitPattern } from "./wait-pattern";

describe("compileWaitPattern", () => {
	it.each([
		"listening on :\\d+",
		"^ready$",
		"(foo)+",
		"[(a+)]+",
		"\\(a+\\)+",
		"(?:error|warn): .*",
		"(?:ab)+",
		"(?<port>\\d+)",
	])("accepts %s", (source) => {
		expect(compileWaitPattern(source)).toBeInstanceOf(RegExp);
	});

	it.each([
		"(a+)+$",
		"(a*)*",
		"(a|a)*",
		"((ab)+)+",
		"(a{1,5})+",
		"(x(a+))*",
		"(?:a+)+",
	])("refuses %s", (source) => {
		expect(() => compileWaitPattern(source)).toThrow();
	});

	it("refuses an invalid pattern", () => {
		expect(() => compileWaitPattern("(")).toThrow(/not a valid/);
	});
});
