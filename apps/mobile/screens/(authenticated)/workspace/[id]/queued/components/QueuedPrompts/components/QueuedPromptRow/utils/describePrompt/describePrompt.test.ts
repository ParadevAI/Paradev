import { expect, test } from "bun:test";
import { formatAttachmentTag, formatPastedText } from "@superset/chat/core";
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

test("a prompt's file tags and pastes are counted, not shown as text", () => {
	expect(
		describePrompt({
			content: [
				{
					type: "text",
					text: `Fix the build\nand the tests\n${formatAttachmentTag({ path: ".superset/attachments/build.log", type: "text/plain" })}\n${formatPastedText("one\ntwo")}`,
				},
				{ type: "attachment", name: "home.png", mimeType: "image/png" },
			],
		}),
	).toEqual({
		text: "Fix the build\nand the tests",
		label: "Fix the build and the tests",
		fileCount: 2,
		lines: 2,
	});
});
