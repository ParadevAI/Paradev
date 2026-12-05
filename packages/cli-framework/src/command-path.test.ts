import { describe, expect, test } from "bun:test";
import { commandPathFromMatch } from "./command-path";

// Pure, so these run on every platform.
describe("commandPathFromMatch", () => {
	test("reads the directory segments of a match", () => {
		expect(commandPathFromMatch("pages/publish/command.ts")).toEqual([
			"pages",
			"publish",
		]);
		expect(commandPathFromMatch("status/command.ts")).toEqual(["status"]);
		expect(commandPathFromMatch("command.ts")).toEqual([]);
	});

	test("reads them from a Windows separator too", () => {
		expect(commandPathFromMatch("pages\\publish\\command.ts")).toEqual([
			"pages",
			"publish",
		]);
		expect(commandPathFromMatch("pages\\meta.ts")).toEqual(["pages"]);
	});
});
