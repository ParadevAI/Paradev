import {
	type FetchStoredPage,
	loadOlderStoredPage,
	loadStoredFirstPage,
	type StoredChat,
} from "@superset/chat/core";
import { cloudTrpcClient } from "renderer/lib/cloud-trpc";

/** Shared by every view of one stored chat, so the next one shows it from cache. */
export function storedChatSnapshotKey(chatSessionId: string | null) {
	return ["stored-chat-snapshot", chatSessionId] as const;
}

function storedPages(chatSessionId: string): FetchStoredPage {
	return (beforeSeq, limit) =>
		cloudTrpcClient.chatHistory.events.query({
			chatSessionId,
			latest: true,
			beforeSeq,
			limit,
		});
}

export function loadStoredChatSnapshot(
	chatSessionId: string,
): Promise<StoredChat | null> {
	return loadStoredFirstPage(chatSessionId, storedPages(chatSessionId));
}

export function loadOlderStoredChat(stored: StoredChat): Promise<StoredChat> {
	return loadOlderStoredPage(stored, storedPages(stored.chatSessionId));
}
