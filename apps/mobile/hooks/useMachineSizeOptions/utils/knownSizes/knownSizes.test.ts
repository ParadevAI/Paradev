import { expect, test } from "bun:test";
import { knownSizes } from "./knownSizes";

test("a size only a newer build knows is left out", () => {
	expect(knownSizes([{ name: "small" }, { name: "64xlarge" }])).toEqual([
		{ name: "small" },
	]);
});
