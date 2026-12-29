import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mobileVersion, parseMobileArgs } from "./mobile.ts";

describe("parseMobileArgs", () => {
	test("defaults to both platforms from main", () => {
		expect(parseMobileArgs([])).toEqual({
			platform: "all",
			yes: false,
		});
	});

	test("refuses a one-platform run without the first run's commit", () => {
		expect(() => parseMobileArgs(["--platform", "android"])).toThrow("--ref");
		expect(
			parseMobileArgs(["--platform", "android", "--ref", "abc123", "--yes"]),
		).toEqual({
			platform: "android",
			ref: "abc123",
			yes: true,
		});
	});

	test("rejects an unknown platform and a flag without a value", () => {
		expect(() => parseMobileArgs(["--platform", "web"])).toThrow();
		expect(() => parseMobileArgs(["--ref", "--yes"])).toThrow("needs a value");
	});
});

describe("mobileVersion", () => {
	test("reads the version from the real app config", () => {
		const source = readFileSync(
			join(import.meta.dir, "../../apps/mobile/app.config.ts"),
			"utf8",
		);
		expect(mobileVersion(source)).toMatch(/^\d+\.\d+\.\d+$/);
	});
});
