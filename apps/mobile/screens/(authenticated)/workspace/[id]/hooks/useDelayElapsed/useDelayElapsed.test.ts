import { describe, expect, it } from "bun:test";
import { delayLeft } from "./useDelayElapsed";

describe("delayLeft", () => {
	it("counts from the start, not from now", () => {
		expect(delayLeft(1_000, 1_300, 500)).toBe(200);
	});

	it("is zero once the delay has passed, so a view mounted late shows at once", () => {
		expect(delayLeft(1_000, 1_800, 500)).toBe(0);
	});
});
