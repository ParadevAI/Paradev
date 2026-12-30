import { expect, test } from "bun:test";
import { reorderVisiblePresets } from "./reorderVisiblePresets";

test("moving scripts across a hidden link keeps its saved position", () => {
	const rows = [{ id: "a" }, { id: "hidden" }, { id: "b" }];
	const visible = new Set(["a", "b"]);
	const moved = reorderVisiblePresets(rows, visible, 1, 0);
	expect(moved.map((row) => row.id)).toEqual(["b", "hidden", "a"]);
	expect(reorderVisiblePresets(moved, visible, 0, 1)).toEqual(rows);
});
