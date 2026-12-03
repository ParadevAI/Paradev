import { describe, expect, test } from "bun:test";
import { partOf } from "./split-parts";

describe("partOf", () => {
	test("a package's part depends only on its path, so it keeps its layer", () => {
		expect(
			["./node_modules/react", "./node_modules/@types/node"].map(partOf),
		).toEqual([4, 2]);
	});
});
