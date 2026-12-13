import {
	type FetchStoredPage,
	fetchOlderStoredPage,
	type StoredChat,
	withLoadedOlder,
	withOlderPage,
} from "@superset/chat/core";
import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** A reread newest page with the older pages the cache already holds for it. */
export function withCachedOlder(
	queryClient: QueryClient,
	key: QueryKey,
	fresh: StoredChat | null,
): StoredChat | null {
	return (
		fresh &&
		withLoadedOlder(fresh, queryClient.getQueryData<StoredChat | null>(key))
	);
}

/** Puts the page before the cached chat in front of whatever the cache holds when it arrives. */
export async function loadOlderIntoCache(
	queryClient: QueryClient,
	key: QueryKey,
	pagesOf: (chatSessionId: string) => FetchStoredPage,
): Promise<boolean> {
	const current = queryClient.getQueryData<StoredChat | null>(key);
	if (!current) return false;
	const older = await fetchOlderStoredPage(
		current,
		pagesOf(current.chatSessionId),
	);
	queryClient.setQueryData<StoredChat | null>(key, (latest) =>
		latest ? withOlderPage(latest, older) : latest,
	);
	return true;
}
