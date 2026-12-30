import {
	type FetchStoredPage,
	fetchOlderStoredPage,
	hasStartedAgain,
	loadStoredFirstPage,
	type StoredChat,
	type StoredItemBody,
	withLoadedOlder,
	withOlderPage,
	withStoredBodies,
} from "./loadStoredChat";

type Updater = (
	current: StoredChat | null | undefined,
) => StoredChat | null | undefined;

/** The part of a React Query client this needs; `null` is a chat the API has no copy of. */
export interface StoredChatCacheClient {
	getQueryData(key: readonly unknown[]): unknown;
	setQueryData(key: readonly unknown[], updater: Updater): unknown;
}

function cachedChat(client: StoredChatCacheClient, key: readonly unknown[]) {
	return client.getQueryData(key) as StoredChat | null | undefined;
}

/** A reread newest page with the older pages and the tool bodies the cache already holds for it. */
export function withCachedOlder(
	client: StoredChatCacheClient,
	key: readonly unknown[],
	fresh: StoredChat | null,
): StoredChat | null {
	return fresh && withLoadedOlder(fresh, cachedChat(client, key));
}

/**
 * Puts the page before the cached chat in front of whatever the cache holds when it arrives.
 * A chat that started again since is replaced by its newest page.
 * False when no page landed, also after one more try on a refetch that moved the chat.
 */
export async function loadOlderIntoCache(
	client: StoredChatCacheClient,
	key: readonly unknown[],
	pagesOf: (chatSessionId: string) => FetchStoredPage,
): Promise<boolean> {
	for (let attempt = 0; attempt < 2; attempt += 1) {
		const current = cachedChat(client, key);
		if (!current) return false;
		const fetchPage = pagesOf(current.chatSessionId);
		const older = await fetchOlderStoredPage(current, fetchPage);
		if (!older) return true;
		if (hasStartedAgain(older)) {
			const fresh = await loadStoredFirstPage(current.chatSessionId, fetchPage);
			client.setQueryData(key, (latest) =>
				latest?.epoch === older.epoch ? fresh : latest,
			);
			return true;
		}
		let landed = false;
		client.setQueryData(key, (latest) => {
			if (!latest) return latest;
			const next = withOlderPage(latest, older);
			landed = next !== latest;
			return next;
		});
		if (landed) return true;
	}
	return false;
}

/** Puts bodies in the cached chat. False when it has started again since, so they are not of this chat. */
export function putBodiesInCache(
	client: StoredChatCacheClient,
	key: readonly unknown[],
	answer: { epoch: string | null; items: readonly StoredItemBody[] },
): boolean {
	if (cachedChat(client, key)?.epoch !== answer.epoch) return false;
	client.setQueryData(
		key,
		(latest) => latest && withStoredBodies(latest, answer.items),
	);
	return true;
}
