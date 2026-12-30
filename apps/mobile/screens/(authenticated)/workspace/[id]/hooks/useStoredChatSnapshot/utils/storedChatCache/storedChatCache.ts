import {
	type FetchStoredPage,
	fetchOlderStoredPage,
	isWholeChat,
	loadStoredFirstPage,
	reachesKept,
	STORED_OPENING_PAGE,
	type StoredChat,
	withKeptBodies,
	withLoadedOlder,
	withOlderPage,
} from "@superset/chat/core";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { isStoredCopy, overStoredCopy } from "../storedCopy";

/** A reread newest page with the older pages and the bodies the cache already holds for it. */
export function withCachedOlder(
	queryClient: QueryClient,
	key: QueryKey,
	fresh: StoredChat | null,
): StoredChat | null {
	const cached = queryClient.getQueryData<StoredChat | null>(key);
	return fresh && withLoadedOlder(withKeptBodies(fresh, cached), cached);
}

/** What the opening page can show at once with no gap to the rows already there; null to keep those rows. */
function openingOver(
	opening: StoredChat,
	merged: StoredChat,
	cached: StoredChat | null | undefined,
): StoredChat | null {
	if (cached && isStoredCopy(cached)) return overStoredCopy(opening, cached);
	return reachesKept(opening, cached) ? merged : null;
}

/**
 * The newest page in two reads: a small outlined one that shows at once, then,
 * once its rows are drawn, the full one. A tool row gets its body from the
 * second read: the activity sheet draws it outside any body request.
 */
export async function loadNewestIntoCache({
	queryClient,
	key,
	chatSessionId,
	fetchOpening,
	fetchFull,
	rowsDrawn,
}: {
	queryClient: QueryClient;
	key: QueryKey;
	chatSessionId: string;
	fetchOpening: FetchStoredPage;
	fetchFull: FetchStoredPage;
	rowsDrawn: () => Promise<void>;
}): Promise<StoredChat | null> {
	const opening = await loadStoredFirstPage(
		chatSessionId,
		fetchOpening,
		STORED_OPENING_PAGE,
	);
	if (!opening) return null;
	const merged = withCachedOlder(queryClient, key, opening) ?? opening;
	if (isWholeChat(merged)) return merged;
	const shown = openingOver(
		opening,
		merged,
		queryClient.getQueryData<StoredChat | null>(key),
	);
	if (shown) {
		queryClient.setQueryData<StoredChat | null>(key, shown);
		await rowsDrawn();
	}
	return withCachedOlder(
		queryClient,
		key,
		await loadStoredFirstPage(chatSessionId, fetchFull),
	);
}

/**
 * Puts the page before the cached chat in front of whatever the cache holds when it arrives.
 * A read of the newest page still under way is waited for: it often brings that page itself.
 * False when no page landed, also after one more try on a refetch that moved the chat.
 */
export async function loadOlderIntoCache(
	queryClient: QueryClient,
	key: QueryKey,
	pagesOf: (chatSessionId: string) => FetchStoredPage,
): Promise<boolean> {
	const start = () =>
		queryClient.getQueryData<StoredChat | null>(key)?.nextBeforeSeq;
	const startBefore = start();
	await queryClient
		.getQueryCache()
		.find({ queryKey: key })
		?.promise?.catch(() => {});
	if (start() !== startBefore) return true;
	for (let attempt = 0; attempt < 2; attempt += 1) {
		const current = queryClient.getQueryData<StoredChat | null>(key);
		if (!current) return false;
		const older = await fetchOlderStoredPage(
			current,
			pagesOf(current.chatSessionId),
		);
		if (!older) return true;
		let landed = false;
		queryClient.setQueryData<StoredChat | null>(key, (latest) => {
			if (!latest) return latest;
			const next = withOlderPage(latest, older);
			landed = next !== latest;
			return next;
		});
		if (landed) return true;
	}
	return false;
}
