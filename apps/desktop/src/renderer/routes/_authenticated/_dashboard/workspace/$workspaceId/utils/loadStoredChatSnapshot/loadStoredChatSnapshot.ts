import {
	type FetchStoredPage,
	loadStoredFirstPage,
	type StoredChat,
} from "@superset/chat/core";
import type { QueryClient } from "@tanstack/react-query";
import { cloudTrpcClient } from "renderer/lib/cloud-trpc";
import { loadOlderIntoCache, withCachedOlder } from "./utils/storedChatCache";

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

/** The newest page, with the older pages the cache holds once it arrives when they still join it. */
export async function loadStoredChatSnapshot(
	queryClient: QueryClient,
	chatSessionId: string,
): Promise<StoredChat | null> {
	const fresh = await loadStoredFirstPage(
		chatSessionId,
		storedPages(chatSessionId),
	);
	return withCachedOlder(
		queryClient,
		storedChatSnapshotKey(chatSessionId),
		fresh,
	);
}

export function loadOlderStoredChat(
	queryClient: QueryClient,
	chatSessionId: string,
): Promise<boolean> {
	return loadOlderIntoCache(
		queryClient,
		storedChatSnapshotKey(chatSessionId),
		storedPages,
	);
}
