import { loadStoredChat, type SessionSnapshot } from "@superset/chat/core";
import { cloudTrpcClient } from "renderer/lib/cloud-trpc";

const PAGE_SIZE = 1000;

const truncatedSnapshots = new WeakSet<SessionSnapshot>();
const truncatedChats = new Set<string>();

/** Whether a stored chat had more history than was loaded. */
export function isTruncatedStoredChat(
	chatSessionId: string,
	snapshot: SessionSnapshot,
): boolean {
	return truncatedChats.has(chatSessionId) || truncatedSnapshots.has(snapshot);
}

/** Shared by every view of one stored chat, so the next one shows it from cache. */
export function storedChatSnapshotKey(chatSessionId: string | null) {
	return ["stored-chat-snapshot", chatSessionId] as const;
}

export async function loadStoredChatSnapshot(
	chatSessionId: string,
): Promise<SessionSnapshot | null> {
	const stored = await loadStoredChat(chatSessionId, (beforeSeq) =>
		cloudTrpcClient.chatHistory.events.query({
			chatSessionId,
			latest: true,
			beforeSeq,
			limit: PAGE_SIZE,
		}),
	);
	if (!stored) return null;
	if (stored.truncated) {
		truncatedSnapshots.add(stored.snapshot);
		truncatedChats.add(chatSessionId);
	} else {
		truncatedChats.delete(chatSessionId);
	}
	return stored.snapshot;
}
