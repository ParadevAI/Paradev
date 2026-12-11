import { describe, expect, it } from "bun:test";
import { getAncestorPath } from "./getAncestorPath";

describe("getAncestorPath", () => {
	it("walks up a file outside the workspace to the filesystem root", () => {
		const file = "/Users/me/Documents/onboarding/guide.pdf";
		expect(getAncestorPath(file, 1)).toBe("/Users/me/Documents/onboarding");
		expect(getAncestorPath(file, 3)).toBe("/Users/me");
		expect(getAncestorPath(file, 5)).toBe("/");
	});

	it("walks up a Windows path", () => {
		expect(getAncestorPath("C:\\repo\\src\\index.ts", 2)).toBe("C:\\repo");
		expect(getAncestorPath("C:\\repo\\src\\index.ts", 3)).toBe("C:\\");
		expect(getAncestorPath("C:\\repo\\src\\index.ts", 4)).toBe("C:\\");
	});

	it("stops at the share root of a UNC path", () => {
		const file = "\\\\server\\share\\dir\\file.ts";
		expect(getAncestorPath(file, 2)).toBe("\\\\server\\share");
		expect(getAncestorPath(file, 4)).toBe("\\\\server\\share");
	});

	it("returns the path itself for zero levels", () => {
		expect(getAncestorPath("/repo/src", 0)).toBe("/repo/src");
	});
});
