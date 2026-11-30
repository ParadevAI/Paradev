import { expect, test } from "bun:test";
import { withoutDefaultAlias } from "./catalog";

test("a runtime's own default alias is not listed as a model", () => {
	expect(
		withoutDefaultAlias([
			{ id: "default", label: "Default (recommended)" },
			{ id: "opus", label: "Opus" },
		]),
	).toEqual([{ id: "opus", label: "Opus" }]);
});
