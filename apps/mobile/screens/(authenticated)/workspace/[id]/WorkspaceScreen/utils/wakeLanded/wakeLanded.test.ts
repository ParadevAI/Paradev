import { expect, test } from "bun:test";
import { wakeLanded } from "./wakeLanded";

const waking = { waking: true, unreachable: false };
const failed = { waking: false, unreachable: true };
const awake = { waking: false, unreachable: false };

test("the box answers once its wake lands, first try or after a failure", () => {
	expect(wakeLanded(waking, awake)).toBe(true);
	expect(wakeLanded(failed, awake)).toBe(true);
	expect(wakeLanded(waking, failed)).toBe(false);
	expect(wakeLanded(awake, awake)).toBe(false);
});
