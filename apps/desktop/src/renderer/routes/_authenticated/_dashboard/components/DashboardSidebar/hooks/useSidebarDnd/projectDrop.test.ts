import { describe, expect, test } from "bun:test";
import { arrayMove } from "@dnd-kit/sortable";
import { crossGroupDropIndex } from "./projectDrop";

const drop = (
	order: string[],
	dragged: string,
	target: string,
	isBelowTarget: boolean,
) => {
	const oldIndex = order.indexOf(dragged);
	const newIndex = order.indexOf(target);
	return arrayMove(
		order,
		oldIndex,
		crossGroupDropIndex({ oldIndex, newIndex, isBelowTarget }),
	);
};

describe("crossGroupDropIndex", () => {
	test("a project dragged up lands on the side of the target it was dropped on", () => {
		expect(drop(["a", "b", "p"], "p", "b", true)).toEqual(["a", "b", "p"]);
		expect(drop(["a", "b", "p"], "p", "b", false)).toEqual(["a", "p", "b"]);
		expect(drop(["a", "b", "p"], "p", "a", true)).toEqual(["a", "p", "b"]);
	});

	test("a project dragged down lands on the side of the target it was dropped on", () => {
		expect(drop(["p", "a", "b"], "p", "a", false)).toEqual(["p", "a", "b"]);
		expect(drop(["p", "a", "b"], "p", "a", true)).toEqual(["a", "p", "b"]);
		expect(drop(["p", "a", "b"], "p", "b", true)).toEqual(["a", "b", "p"]);
	});
});
