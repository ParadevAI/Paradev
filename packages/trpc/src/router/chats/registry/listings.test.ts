import { expect, test } from "bun:test";
import { LISTINGS } from "./listings";

test("no listing tells a Dev to keep notes in memory/you.md, which function turns do not load", () => {
	for (const listing of LISTINGS)
		expect(JSON.stringify(listing)).not.toContain("memory/you.md");
});
