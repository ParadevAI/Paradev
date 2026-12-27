import { expect, test } from "bun:test";
import { promptsText } from "./promptsText";

test("queued prompts join into one draft, a blank line apart", () => {
	expect(
		promptsText([
			[{ type: "text", text: "first" }],
			[{ type: "text", text: "second" }],
		]),
	).toBe("first\n\nsecond");
});
