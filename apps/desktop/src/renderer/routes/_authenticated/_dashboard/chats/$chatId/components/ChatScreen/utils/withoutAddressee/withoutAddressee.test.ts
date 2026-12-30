import { expect, test } from "bun:test";
import { withoutAddressee } from "./withoutAddressee";

const DEVS = [{ name: "sol" }, { name: "Ana Maria" }];

test.each([
	["@sol fix the export", "fix the export"],
	["@Sol, fix the export", "fix the export"],
	["@ana maria: where do we eat?", "where do we eat?"],
	["Ask @sol to fix the export", "Ask @sol to fix the export"],
	["@solveig fix the export", "@solveig fix the export"],
	["@sol", "@sol"],
])("%s", (title, shown) => {
	expect(withoutAddressee(title, DEVS)).toBe(shown);
});
