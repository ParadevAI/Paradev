import { expect, test } from "bun:test";
import { keepSameMap } from "./useSameMap";

test("an equal rebuilt Map is the previous one, and a changed one keeps its unchanged values", () => {
	const previous = new Map([
		["m1", [{ id: "w1" }]],
		["m2", [{ id: "w2" }]],
	]);
	const equal = new Map([
		["m1", [{ id: "w1" }]],
		["m2", [{ id: "w2" }]],
	]);
	expect(keepSameMap(previous, equal)).toBe(previous);

	const changed = new Map([
		["m1", [{ id: "w1" }]],
		["m2", [{ id: "w3" }]],
	]);
	const kept = keepSameMap(previous, changed);
	expect(kept).not.toBe(previous);
	expect(kept.get("m1")).toBe(previous.get("m1"));
	expect(kept.get("m2")).toEqual([{ id: "w3" }]);
});
