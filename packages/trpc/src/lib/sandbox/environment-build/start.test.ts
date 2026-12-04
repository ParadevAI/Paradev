import { expect, test } from "bun:test";
import { deleteStaleBuildBoxes } from "./start";

test("a stale build's boxes are all deleted, its template box too, past one that fails", async () => {
	const deleted: string[] = [];
	await deleteStaleBuildBoxes(["aaa"], async (name) => {
		deleted.push(name);
		if (name === "envb-aaa") throw new Error("busy");
	});
	expect(deleted).toEqual(["envb-aaa", "envb-aaa-fresh", "envb-aaa-tpl"]);
});
