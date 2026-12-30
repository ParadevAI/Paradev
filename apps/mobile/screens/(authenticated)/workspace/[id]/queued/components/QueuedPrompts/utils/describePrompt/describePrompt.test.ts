import { expect, test } from "bun:test";
import { describePrompt } from "./describePrompt";

test("a prompt with only attachments is labelled with their names", () => {
	expect(
		describePrompt({
			content: [
				{ type: "attachment", name: "home.png", mimeType: "image/png" },
				{ type: "attachment", name: "notes.pdf", mimeType: "application/pdf" },
			],
		}).label,
	).toBe("home.png, notes.pdf");
});
