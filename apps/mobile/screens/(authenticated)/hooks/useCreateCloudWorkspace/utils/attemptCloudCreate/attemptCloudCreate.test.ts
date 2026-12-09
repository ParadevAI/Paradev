import { expect, test } from "bun:test";
import { attemptCloudCreate } from "./attemptCloudCreate";

const reuse = { id: "w", sessionId: "s", terminalId: "t" };

test.each([
	[false, false, "created"],
	[true, true, "landed"],
	[true, false, "failed"],
])("a retry that fails (%p) and is listed (%p) is %s, with the same ids", async (fails, listed, outcome) => {
	const sent: unknown[] = [];
	const result = await attemptCloudCreate({
		reuse,
		newId: () => "fresh",
		open: () => {},
		create: async (ids) => {
			sent.push(ids);
			if (fails) throw new Error("lost");
		},
		listed: async () => listed,
	});
	expect([result.outcome, sent]).toEqual([outcome, [reuse]]);
});
