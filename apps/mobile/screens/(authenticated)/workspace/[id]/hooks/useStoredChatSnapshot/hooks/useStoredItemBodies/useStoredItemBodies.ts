import {
	createItemBodyRequester,
	hasOmittedBody,
	type ItemBodiesStatus,
	putBodiesInCache,
	type StoredItem,
} from "@superset/chat/core";
import { useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { apiClient } from "@/lib/trpc/client";
import { storedSnapshotKey } from "../../utils/storedSnapshotKey";

/** The ids travel in the URL, and one body can be 400 KB. */
const BODIES_PER_REQUEST = 25;

export interface StoredItemBodies {
	request: (itemIds: readonly string[]) => void;
	status: ItemBodiesStatus;
	retry: () => void;
	/** The bodies read so far, also of items older than the cached copy's pages. */
	read: readonly StoredItem[];
}

const NOTHING_READ: readonly StoredItem[] = [];

/** An API older than `itemBodies` answers NOT_FOUND, as a newer one does for a chat that is gone. */
function isNotFound(error: unknown): boolean {
	return error instanceof TRPCClientError && error.data?.code === "NOT_FOUND";
}

/** Reads the tool bodies that a stored chat's pages leave out into its cached copy, as rows ask for them. */
export function useStoredItemBodies(
	api: Pick<typeof apiClient, "chatHistory">,
	chatSessionId: string | null,
): StoredItemBodies {
	const queryClient = useQueryClient();
	const [readItems, setReadItems] = useState(NOTHING_READ);
	const requester = useMemo(
		() =>
			createItemBodyRequester({
				maxPerRequest: BODIES_PER_REQUEST,
				isFinal: isNotFound,
				read: async (itemIds, signal) => {
					if (chatSessionId === null) return [];
					const answer = await api.chatHistory.itemBodies.query(
						{ chatSessionId, itemIds: [...itemIds] },
						{ context: { skipBatch: true } },
					);
					const key = storedSnapshotKey(chatSessionId);
					if (!putBodiesInCache(queryClient, key, answer))
						throw new Error(
							"The chat started again while its bodies were read",
						);
					const filled = answer.items.filter(
						({ item }) => !hasOmittedBody(item),
					);
					if (!signal.aborted) setReadItems((prev) => [...prev, ...filled]);
					return filled.map(({ item }) => item.id);
				},
			}),
		[api, chatSessionId, queryClient],
	);
	useEffect(
		() => () => {
			requester.reset();
			setReadItems(NOTHING_READ);
		},
		[requester],
	);
	const status = useSyncExternalStore(
		requester.subscribe,
		requester.getStatus,
		requester.getStatus,
	);
	return useMemo(
		() => ({
			request: requester.request,
			status,
			retry: requester.retry,
			read: readItems,
		}),
		[requester, status, readItems],
	);
}
