import { describe, expect, test } from "bun:test";
import { parseOsc7Cwd } from "./osc7-cwd";

const hosts = new Set(["", "localhost", "mac"]);

describe("parseOsc7Cwd", () => {
	test("reads a local path and decodes percent-escapes", () => {
		expect(parseOsc7Cwd("file://mac/Users/me/my%20docs", hosts)).toBe(
			"/Users/me/my docs",
		);
		expect(parseOsc7Cwd("file:///tmp/a", hosts)).toBe("/tmp/a");
	});

	test("ignores a remote host, such as a shell inside ssh", () => {
		expect(parseOsc7Cwd("file://build-box/home/me", hosts)).toBeNull();
	});

	test("ignores non-file URLs, bad escapes and oversized input", () => {
		expect(parseOsc7Cwd("https://mac/tmp", hosts)).toBeNull();
		expect(parseOsc7Cwd("file://mac/%E0%A4%A", hosts)).toBeNull();
		expect(parseOsc7Cwd("not a url", hosts)).toBeNull();
		expect(parseOsc7Cwd(`file://mac/${"a".repeat(5000)}`, hosts)).toBeNull();
	});
});
