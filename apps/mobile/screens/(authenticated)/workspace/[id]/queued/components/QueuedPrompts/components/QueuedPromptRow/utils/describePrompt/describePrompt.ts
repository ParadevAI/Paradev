import {
	attachmentDisplayName,
	countLines,
	firstLine,
	parseAttachmentTags,
	userMessageText,
} from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";

export function describePrompt(prompt: Pick<UserMessage, "content">): {
	/** What the user typed, without the quotes, pastes and files sent with it. */
	text: string;
	/** `text`, or what stands in for it when the prompt has none. */
	label: string;
	fileCount: number;
	lines: number;
} {
	const { text, attachments, pastedTexts, quotes } = parseAttachmentTags(
		userMessageText(prompt),
	);
	const fileNames = [
		...attachments.map(attachmentDisplayName),
		...prompt.content.flatMap((part) =>
			part.type === "attachment" ? [part.name] : [],
		),
	];
	const label =
		text ||
		firstLine(pastedTexts[0] ?? quotes[0] ?? "") ||
		fileNames.join(", ");
	return {
		text,
		label: label.replace(/\n/g, " "),
		fileCount: fileNames.length,
		lines: pastedTexts.reduce((sum, paste) => sum + countLines(paste), 0),
	};
}
