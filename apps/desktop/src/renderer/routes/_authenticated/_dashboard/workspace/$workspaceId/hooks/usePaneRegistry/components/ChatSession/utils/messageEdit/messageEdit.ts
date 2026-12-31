import {
	changedPaths,
	continuationKind,
	readBookkeeping,
	type SessionSnapshot,
	type TurnGroup,
	userMessageText,
} from "@superset/chat/core";
import type { Item, ToolCall, UserMessage } from "@superset/chat/protocol";
import { parseAttachmentTags } from "../attachmentTags";
import { buildChatHandoffTranscript } from "../chatHandoffTranscript";

export function editableMessageIds(
	groups: TurnGroup[],
	harness: string | undefined,
): Set<string> {
	const ids = new Set<string>();
	for (const group of groups) {
		for (const entry of group.entries) {
			if (entry.kind !== "item" || entry.item.kind !== "user_message") continue;
			const message = entry.item as UserMessage;
			if (continuationKind(message)) continue;
			const raw = userMessageText(message);
			if (readBookkeeping(harness, raw)) continue;
			if (!parseAttachmentTags(raw).text) continue;
			ids.add(message.id);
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

/** How many files the agent changed from `itemId` on: a rewind leaves them as they are. */
export function filesChangedFrom(
	groups: TurnGroup[],
	itemId: string,
	items: SessionSnapshot["items"],
): number {
	const after = new Set<string>();
	const paths = new Set<string>();
	const count = (item: Item) => {
		after.add(item.id);
		if (item.kind !== "tool_call") return;
		for (const path of changedPaths(item as ToolCall)) paths.add(path);
	};
	let reached = false;
	for (const group of groups) {
		for (const entry of group.entries) {
			if (entry.kind === "tool_run") {
				if (reached) for (const call of entry.items) count(call);
			} else if (entry.item.id === itemId) reached = true;
			else if (reached) count(entry.item);
		}
	}
	const isNested = (id: string | undefined): boolean =>
		id !== undefined &&
		(after.has(id) || isNested(items.get(id)?.item.parentItemId));
	for (const { item } of items.values())
		if (!after.has(item.id) && isNested(item.parentItemId)) count(item);
	return paths.size;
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
