import { expect, test } from "bun:test";
import {
	formatAttachmentTag,
	parseAttachmentTags,
	userMessageText,
	withQuotedReplies,
} from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { editedPromptContent } from "./editedPromptContent";

test("an edit changes only the text and keeps quotes, pastes and files", () => {
	const image: UserContent = {
		type: "attachment",
		attachmentId: "attachment-1",
		name: "home.png",
		mimeType: "image/png",
	};
	const tag = {
		path: ".superset/attachments/log-0123456789ab.txt",
		type: "text/plain",
	};
	const original: UserContent[] = [
		{
			type: "text",
			text: `${withQuotedReplies(["a quote"], "old text")}\n${formatAttachmentTag(tag)}\n<pasted_text lines="2">\none\ntwo\n</pasted_text>`,
		},
		image,
	];

	const edited = editedPromptContent(original, "  new text\nsecond line ");

	expect(edited[1]).toEqual(image);
	expect(parseAttachmentTags(userMessageText({ content: edited }))).toEqual({
		...parseAttachmentTags(userMessageText({ content: original })),
		text: "new text\nsecond line",
	});
});
