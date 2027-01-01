import { isPromptNotQueued } from "../../protocol/errors";
import type { UserContent, UserMessage } from "../../protocol/items";
import {
	formatAttachmentTag,
	parseAttachmentTags,
} from "../attachmentTags/attachmentTags";
import { formatPastedText } from "../pastedText/pastedText";
import { withQuotedReplies } from "../quotedReplies/quotedReplies";
import { userMessageText } from "../transcript/transcript";

/** A queued prompt with new text, and the trigger, quotes, pastes and files it already carried. */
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
		...pastedTexts.map(formatPastedText),
	]
		.filter(Boolean)
		.join("\n");
	return [
		{ type: "text", text: `${automation?.prefix ?? ""}${body}` },
		...content.filter((part) => part.type !== "text"),
	];
}

/** Removes every prompt it can, then throws the first failure. A prompt that already left the queue is not one. */
export async function removeQueuedPrompts(
	prompts: readonly UserMessage[],
	remove: (itemId: string) => Promise<void>,
): Promise<void> {
	const results = await Promise.allSettled(
		prompts.map((prompt) => remove(prompt.id)),
	);
	for (const result of results) {
		if (result.status === "fulfilled") continue;
		const { reason } = result;
		if (reason instanceof Error && isPromptNotQueued(reason.message)) continue;
		throw reason;
	}
}
