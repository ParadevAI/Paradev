import { describe, expect, it } from "bun:test";
import type { UserContent, UserMessage } from "@superset/chat/protocol";
import { editedQueuedContent, queuedEditText } from "./queuedEdit";

const queued = (content: UserContent[]): UserMessage => ({
	id: "item-1",
	kind: "user_message",
	startedAtMs: 0,
	queued: true,
	content,
});

const attachment: UserContent = {
	type: "attachment",
	fileId: "8b0c1f0e-3a52-4f0e-9a43-2f6a3c1d9e10",
	name: "screen.png",
	mimeType: "image/png",
};
const hidden: UserContent = { type: "text", text: "context", hidden: true };

describe("queued message edits", () => {
	it("edits only the typed text and keeps quotes, tags, attachments and hidden parts", () => {
		const tag =
			'<attachment path=".superset/attachments/notes.md" type="text/markdown" />';
		const prompt = queued([
			hidden,
			{
				type: "text",
				text: `<quoted_reply lines="1">\nearlier\n</quoted_reply>\n\nfix it\n${tag}`,
			},
			attachment,
		]);
		expect(queuedEditText(prompt)).toBe("fix it");
		expect(editedQueuedContent(prompt, "  fix it properly ")).toEqual([
			{
				type: "text",
				text: `<quoted_reply lines="1">\nearlier\n</quoted_reply>\n\nfix it properly\n${tag}`,
			},
			hidden,
			attachment,
		]);
	});

	it("does not offer an edit that would drop a pasted-text block", () => {
		const prompt = queued([
			{
				type: "text",
				text: 'look\n\n<pasted_text lines="1">\nlog\n</pasted_text>',
			},
		]);
		expect(queuedEditText(prompt)).toBeNull();
	});
});
