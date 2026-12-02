import {
	formatAttachmentTag,
	parseAttachmentTags,
	userMessageText,
	withQuotedReplies,
} from "@superset/chat/core";
import type { UserContent, UserMessage } from "@superset/chat/protocol";

export function queuedEditText(prompt: UserMessage): string | null {
	const { text, pastedTexts } = parseAttachmentTags(userMessageText(prompt));
	return pastedTexts.length > 0 ? null : text;
}

export function editedQueuedContent(
	prompt: UserMessage,
	text: string,
): UserContent[] {
	const { attachments, quotes } = parseAttachmentTags(userMessageText(prompt));
	const body = [
		withQuotedReplies(quotes, text.trim()),
		...attachments.map((attachment) => formatAttachmentTag(attachment)),
	]
		.filter(Boolean)
		.join("\n");
	return [
		{ type: "text", text: body },
		...prompt.content.filter((part) => part.type !== "text" || part.hidden),
	];
}
