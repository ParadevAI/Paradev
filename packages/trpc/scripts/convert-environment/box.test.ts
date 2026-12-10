import { expect, test } from "bun:test";
import { bundleHash } from "./box";

test("bundleHash takes the box's sha and refuses a box with no bundle file", () => {
	const sha = "034bae0cc07b".padEnd(64, "0");
	expect(bundleHash(`${sha}\n`)).toBe(sha);
	expect(() => bundleHash("")).toThrow("no bundle hash on the box");
});
