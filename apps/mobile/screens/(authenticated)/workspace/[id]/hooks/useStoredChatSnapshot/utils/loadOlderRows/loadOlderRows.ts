import {
	deriveTimeline,
	type FetchStoredPage,
	loadOlderIntoCache,
	type StoredChat,
} from "@superset/chat/core";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { chatRows, groupActivity } from "../../../../utils/chatRows";

function rowCount({ snapshot }: StoredChat): number {
	const harness = snapshot.session?.harness;
	const awaitingBackground = snapshot.session?.awaitingBackground === true;
	return groupActivity(
		chatRows(deriveTimeline(snapshot, { harness }), [], {
			awaitingBackground,
			live: false,
		}),
	).length;
}

/**
 * Loads older pages until one brings a row. A long run of steps is one row, and
 * the list asks for more only when its rows change, so a page that all went into
 * that row would end the loading. False when a page did not land.
 */
export async function loadOlderRows(
	queryClient: QueryClient,
	key: QueryKey,
	pagesOf: (chatSessionId: string) => FetchStoredPage,
): Promise<boolean> {
	const cached = () => queryClient.getQueryData<StoredChat | null>(key);
	const before = cached();
	if (!before) return false;
	const rows = rowCount(before);
	while (true) {
		if (!(await loadOlderIntoCache(queryClient, key, pagesOf))) return false;
		const now = cached();
		if (!now?.hasOlder || rowCount(now) !== rows) return true;
	}
}
