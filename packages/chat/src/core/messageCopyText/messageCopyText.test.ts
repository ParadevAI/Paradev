import { expect, test } from "bun:test";
import { messageCopyText } from "./messageCopyText";

test("a copied message is its quotes as markdown, its text, then its pastes", () => {
	expect(
		messageCopyText({
			quotes: ["first line\n\nlast line"],
			text: "why?",
			pastedTexts: ["log"],
		}),
	).toBe("> first line\n>\n> last line\n\nwhy?\n\nlog");
});

test("a message with only files has nothing to copy", () => {
	expect(messageCopyText({ quotes: [], text: "", pastedTexts: [] })).toBe("");
});
