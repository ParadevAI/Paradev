import { expect, test } from "bun:test";
import { joinDrafts } from "./joinDrafts";

test("handed-back text goes after a waiting draft", () => {
	expect(joinDrafts("kept", "typed")).toBe("kept\n\ntyped");
	expect(joinDrafts(null, "typed")).toBe("typed");
});
