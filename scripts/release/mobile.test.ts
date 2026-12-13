import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mobileVersion, parseMobileArgs } from "./mobile.ts";

describe("parseMobileArgs", () => {
	test("defaults to both platforms from main", () => {
		expect(parseMobileArgs([])).toEqual({
			command: "release",
			platform: "all",
			yes: false,
		});
	});

	test("refuses a one-platform run without the first run's commit", () => {
		expect(() => parseMobileArgs(["--platform", "android"])).toThrow("--ref");
		expect(
			parseMobileArgs(["--platform", "android", "--ref", "abc123", "--yes"]),
		).toEqual({
			command: "release",
			platform: "android",
			ref: "abc123",
			yes: true,
		});
	});

	test("rejects an unknown platform and a flag without a value", () => {
		expect(() => parseMobileArgs(["--platform", "web"])).toThrow();
		expect(() => parseMobileArgs(["--ref", "--yes"])).toThrow("needs a value");
	});

	test("parses review", () => {
		expect(
			parseMobileArgs([
				"review",
				"--whats-new",
				"Fixes",
				"--build",
				"158",
				"--dry-run",
			]),
		).toEqual({
			command: "review",
			whatsNew: "Fixes",
			build: "158",
			dryRun: true,
		});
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
