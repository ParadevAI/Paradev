import { expect, test } from "bun:test";
import { fellAsleep } from "./fellAsleep";

test("only a box seen awake that turns asleep needs a new wake", () => {
	expect(fellAsleep("awake", "asleep")).toBe(true);
	expect(fellAsleep("asleep", "asleep")).toBe(false);
	expect(fellAsleep(null, "asleep")).toBe(false);
	expect(fellAsleep("asleep", "awake")).toBe(false);
});
