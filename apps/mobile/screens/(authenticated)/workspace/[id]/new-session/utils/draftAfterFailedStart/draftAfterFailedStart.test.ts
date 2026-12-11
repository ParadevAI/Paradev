import { expect, test } from "bun:test";
import { draftAfterFailedStart } from "./draftAfterFailedStart";

test("a failed start gives the typed messages back after any waiting draft", () => {
	const typed = [
		[{ type: "text" as const, text: "first" }],
		[
			{ type: "text" as const, text: "context", hidden: true },
			{ type: "text" as const, text: "second" },
		],
	];
	expect(draftAfterFailedStart(typed, null)).toBe("first\n\nsecond");
	expect(draftAfterFailedStart(typed, "kept")).toBe("kept\n\nfirst\n\nsecond");
	expect(draftAfterFailedStart([], null)).toBeNull();
});
