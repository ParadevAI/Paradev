import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	findOrCreateVersion,
	nextPatch,
	replaceVersion,
} from "./submit-review";

describe("nextPatch", () => {
	test("bumps the patch number", () => {
		expect(nextPatch("1.2.1")).toBe("1.2.2");
		expect(nextPatch("1.9.9")).toBe("1.9.10");
	});

	test("rejects anything but x.y.z", () => {
		expect(() => nextPatch("1.2")).toThrow();
	});
});

describe("replaceVersion", () => {
	test("bumps both version files in place", () => {
		for (const file of ["app.config.ts", "store.config.js"]) {
			const source = readFileSync(join(import.meta.dir, "..", file), "utf8");
			const current =
				/\bversion: (?:process\.env\.APP_STORE_VERSION \?\? )?"([\d.]+)"/.exec(
					source,
				)?.[1];
			expect(current).toBeDefined();
			const updated = replaceVersion(source, current as string, "9.9.9");
			expect(updated).toContain('"9.9.9"');
			expect(updated?.replace('"9.9.9"', `"${current}"`)).toBe(source);
		}
	});

	test("leaves a file on another version alone", () => {
		expect(replaceVersion('version: "1.2.2",', "1.2.1", "1.2.2")).toBeNull();
	});
});

describe("findOrCreateVersion", () => {
	const ascWithVersionIn = (appVersionState: string) => ({
		list: async () => [
			{ id: "v1", type: "appStoreVersions", attributes: { appVersionState } },
		],
		post: async () => {
			throw new Error("must reuse the existing version");
		},
	});

	test("resumes a version left in a review submission that was never sent", async () => {
		expect(
			await findOrCreateVersion(
				ascWithVersionIn("READY_FOR_REVIEW"),
				"app",
				"1.2.5",
			),
		).toBe("v1");
	});

	test("refuses a version already waiting for review", async () => {
		expect(
			findOrCreateVersion(
				ascWithVersionIn("WAITING_FOR_REVIEW"),
				"app",
				"1.2.5",
			),
		).rejects.toThrow("nothing to submit");
	});
});
