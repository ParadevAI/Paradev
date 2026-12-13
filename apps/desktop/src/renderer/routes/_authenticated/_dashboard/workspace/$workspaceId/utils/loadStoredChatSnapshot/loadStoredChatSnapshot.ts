import {
	type FetchStoredPage,
	fetchOlderStoredPage,
	loadStoredFirstPage,
	type OlderStoredPage,
	type StoredChat,
	withLoadedOlder,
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

/** The newest page, with the older pages `kept` already loaded when they still join it. */
export async function loadStoredChatSnapshot(
	chatSessionId: string,
	kept: StoredChat | null | undefined,
): Promise<StoredChat | null> {
	const fresh = await loadStoredFirstPage(
		chatSessionId,
		storedPages(chatSessionId),
	);
	return fresh && withLoadedOlder(fresh, kept);
}

export function fetchOlderStoredChat(
	stored: StoredChat,
): Promise<OlderStoredPage | null> {
	return fetchOlderStoredPage(stored, storedPages(stored.chatSessionId));
}
