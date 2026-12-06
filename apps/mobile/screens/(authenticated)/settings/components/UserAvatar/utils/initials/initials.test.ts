import { describe, expect, test } from "bun:test";
import { initials } from "./initials";

describe("initials", () => {
	test("first letters of the first two names", () => {
		expect(initials("Satya Patel")).toBe("SP");
		expect(initials("Maria José Fernández")).toBe("MJ");
		expect(initials("kiet")).toBe("K");
	});

	test("extra spaces do not count as names", () => {
		expect(initials("  Satya   Patel ")).toBe("SP");
		expect(initials("Satya\t\nPatel")).toBe("SP");
	});

	test("an empty name still shows something", () => {
		expect(initials("")).toBe("?");
		expect(initials("   ")).toBe("?");
	});
});
