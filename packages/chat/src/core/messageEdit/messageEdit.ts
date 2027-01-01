import type { UserMessage } from "../../protocol/items";
import { parseAttachmentTags } from "../attachmentTags/attachmentTags";
import { readBookkeeping } from "../bookkeeping/readBookkeeping";
import { buildChatHandoffTranscript } from "../chatHandoffTranscript/chatHandoffTranscript";
import { continuationKind } from "../continuePrompt/continuePrompt";
import { withQuotedReplies } from "../quotedReplies/quotedReplies";
import type { SessionSnapshot } from "../reducer/reducer";
import type { TurnGroup } from "../timeline/deriveTimeline";
import { userMessageText } from "../transcript/transcript";

/** A rewind resends only text, so a message that carries files is not editable. */
export function isEditableMessage(
	message: UserMessage,
	harness: string | undefined,
): boolean {
	if (continuationKind(message)) return false;
	if (message.content.some((part) => part.type === "attachment")) return false;
	const raw = userMessageText(message);
	if (readBookkeeping(harness, raw)) return false;
	const { text, attachments, pastedTexts } = parseAttachmentTags(raw);
	return (
		text.length > 0 && attachments.length === 0 && pastedTexts.length === 0
	);
}

/** The prompt that replaces `message`: its new text, with the automation context and quotes it had. */
export function editedPrompt(message: UserMessage, text: string): string {
	const { automation, quotes } = parseAttachmentTags(userMessageText(message));
	return (automation?.prefix ?? "") + withQuotedReplies(quotes, text);
}

export function editableMessageIds(
	groups: TurnGroup[],
	harness: string | undefined,
): Set<string> {
	const ids = new Set<string>();
	for (const group of groups) {
		for (const entry of group.entries) {
			if (entry.kind !== "item" || entry.item.kind !== "user_message") continue;
			const message = entry.item as UserMessage;
			if (isEditableMessage(message, harness)) ids.add(message.id);
		}
	}
	return ids;
}

/** The timeline as it stood just before `itemId` was sent. */
export function timelineBefore(
	groups: TurnGroup[],
	itemId: string,
): TurnGroup[] {
	const kept: TurnGroup[] = [];
	for (const group of groups) {
		const index = group.entries.findIndex(
			(entry) => entry.kind === "item" && entry.item.id === itemId,
		);
		if (index === -1) {
			kept.push(group);
			continue;
		}
		if (index > 0)
			kept.push({ ...group, entries: group.entries.slice(0, index) });
		return kept;
	}
	return kept;
}

export function rewindTranscript(
	groups: TurnGroup[],
	itemId: string,
	snapshot: SessionSnapshot,
	agentLabel: string,
): string {
	return buildChatHandoffTranscript(
		timelineBefore(groups, itemId),
		snapshot,
		agentLabel,
	);
}
