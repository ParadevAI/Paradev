import {
	countLines,
	formatAttachmentTag,
	parseAttachmentTags,
	userMessageText,
	withQuotedReplies,
} from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";

/** A queued prompt with new text, and the quotes, pastes and files it already carried. */
export function editedPromptContent(
	content: UserContent[],
	text: string,
): UserContent[] {
	const { automation, quotes, attachments, pastedTexts } = parseAttachmentTags(
		userMessageText({ content }),
	);
	const body = [
		withQuotedReplies(quotes, text.trim()),
		...attachments.map(formatAttachmentTag),
		...pastedTexts.map(
			(paste) =>
				`<pasted_text lines="${countLines(paste)}">\n${paste}\n</pasted_text>`,
		),
	]
		.filter(Boolean)
		.join("\n");
	return [
		{ type: "text", text: `${automation?.prefix ?? ""}${body}` },
		...content.filter((part) => part.type !== "text"),
	];
}
