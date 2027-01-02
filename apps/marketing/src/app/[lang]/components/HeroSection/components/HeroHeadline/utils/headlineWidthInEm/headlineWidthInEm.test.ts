import { expect, test } from "bun:test";
import { headlineWidthInEm } from "./headlineWidthInEm";

test("returns the widest line, counting wide scripts as wider", () => {
	expect(headlineWidthInEm(["Run an Army of", "Coding Agents"])).toBe(7);
	expect(headlineWidthInEm(["エージェント軍団で", "abcd"])).toBe(9);
	expect(headlineWidthInEm(["Агентов", "Agents"])).toBeCloseTo(4.2);
});
