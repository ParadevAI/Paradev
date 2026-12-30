import { describe, expect, it } from "bun:test";
import { getDefaultProjectsDir } from "./getDefaultProjectsDir";

describe("getDefaultProjectsDir", () => {
	it("returns the visible Paradev folder in a POSIX home directory", () => {
		expect(getDefaultProjectsDir("/Users/me")).toBe("/Users/me/Paradev");
		expect(getDefaultProjectsDir("/home/me")).toBe("/home/me/Paradev");
	});

	it("uses backslashes for a Windows home directory", () => {
		expect(getDefaultProjectsDir("C:\\Users\\me")).toBe(
			"C:\\Users\\me\\Paradev",
		);
	});

	it("does not double the separator after a trailing one", () => {
		expect(getDefaultProjectsDir("/home/me/")).toBe("/home/me/Paradev");
		expect(getDefaultProjectsDir("C:\\")).toBe("C:\\Paradev");
	});
});
