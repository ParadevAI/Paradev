import {
	type FetchStoredPage,
	loadStoredFirstPage,
	type SessionSnapshot,
	STORED_OPENING_PAGE,
	type StoredEventsPage,
	withCachedOlder,
} from "@superset/chat/core";
import {
	type QueryClient,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useCallback, useContext, useState } from "react";
import { neverLoaded } from "@/lib/query";
import { apiClient } from "@/lib/trpc/client";
import { historyReadTiming } from "@/lib/trpc/utils/timedFetch";
import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { logChatTiming } from "../useChatTimingLog";
import { LoadClockContext } from "../useLoadClock";
import { storedChatsQuery } from "../useStoredChats";
import {
	type StoredItemBodies,
	useStoredItemBodies,
} from "./hooks/useStoredItemBodies";
import { loadOlderRows } from "./utils/loadOlderRows";
import { refetchStoredOnMount } from "./utils/refetchStoredOnMount";
import { newestPageFor, reusesNewestPage } from "./utils/reusesNewestPage";
import { storedChatTarget } from "./utils/storedChatTarget";
import { readStoredCopy, storedCopyWriter } from "./utils/storedCopy";
import { storedSnapshotKey } from "./utils/storedSnapshotKey";

const STALE_MS = 60_000;

type NewestPage = StoredEventsPage & { chatSessionId: string };

if (__DEV__) historyReadTiming.log = (label) => logChatTiming(label, null);

function timedDecode<T extends { events: readonly unknown[] } | null>(
	name: string,
	read: Promise<T>,
): Promise<T> {
	if (!__DEV__) return read;
	return read.then((page) => {
		logChatTiming(`${name} decoded events=${page?.events.length ?? 0}`, null);
		return page;
	});
}

export function newestPageQuery(workspaceId: string | null) {
	return {
		queryKey: ["cloud", "chatHistory", "newestPage", workspaceId],
		queryFn: () => {
			if (__DEV__) logChatTiming("request newestOfWorkspace sent", null);
			return timedDecode(
				"chatHistory.newestOfWorkspace",
				apiClient.chatHistory.newestOfWorkspace.query(
					{
						workspaceId: workspaceId as string,
						limit: STORED_OPENING_PAGE,
						outline: true,
					},
					{ context: { skipBatch: true } },
				),
			);
		},
		staleTime: STALE_MS,
		retry: false,
	};
}

/** Pages without tool bodies: `useStoredItemBodies` reads one when its row shows. */
function storedPages(
	chatSessionId: string,
	newest: NewestPage | null = null,
): FetchStoredPage {
	return (beforeSeq, limit) => {
		if (beforeSeq === undefined && newest) return Promise.resolve(newest);
		if (__DEV__)
			logChatTiming(`request events sent beforeSeq=${beforeSeq}`, null);
		return timedDecode(
			"chatHistory.events",
			apiClient.chatHistory.events.query(
				{ chatSessionId, latest: true, beforeSeq, limit, outline: true },
				{ context: { skipBatch: true } },
			),
		);
	};
}

function storedSnapshotQuery(
	storedId: string | null,
	newestPage: () => Promise<NewestPage | null>,
	queryClient: QueryClient,
) {
	return {
		queryKey: storedSnapshotKey(storedId),
		queryFn: async () => {
			const id = storedId as string;
			const keepCopy = storedCopyWriter();
			const newest = newestPageFor(await newestPage(), id);
			return loadStoredFirstPage(
				id,
				storedPages(id, newest),
				STORED_OPENING_PAGE,
			)
				.then((fresh) =>
					withCachedOlder(queryClient, storedSnapshotKey(storedId), fresh),
				)
				.then((stored) => {
					keepCopy(id, stored);
					if (__DEV__)
						logChatTiming(
							`events parsed items=${stored?.snapshot.items.size ?? 0}`,
							null,
						);
					return stored;
				})
				.catch((error: unknown) => {
					// A chat the database never got a copy of.
					if (
						error instanceof TRPCClientError &&
						error.data?.code === "NOT_FOUND"
					) {
						keepCopy(id, null);
						return null;
					}
					throw error;
				});
		},
		initialData: () => (storedId ? readStoredCopy(storedId) : undefined),
		initialDataUpdatedAt: 0,
		staleTime: STALE_MS,
		retry: (failures: number) =>
			failures < 2 &&
			queryClient.getQueryData(storedSnapshotKey(storedId)) != null,
	};
}

export interface StoredChat {
	sessionId: string | null;
	/** The session is a chat, whether or not the database has a copy of it. */
	isChat: boolean;
	snapshot: SessionSnapshot | null;
	/** More history than the cap: only the newest part shows. */
	truncated: boolean;
	hasOlder: boolean;
	/** Puts the page before the shown one in front; false when there was nothing to load. */
	loadOlder: () => Promise<boolean>;
	bodies: StoredItemBodies;
	loading: boolean;
	/** The last read failed: there is nothing to show, or what shows can be old. */
	failed: boolean;
	retrying: boolean;
	/** Reads again what failed; nothing when no read did. */
	retry: () => void;
}

/**
 * A cloud chat as the database holds it, so the screen shows the conversation
 * while the box wakes. A session of unknown kind is looked up in the API's
 * list first: a terminal id is refused by `chatHistory.events`. A null
 * `sessionId` takes the newest listed chat.
 */
export function useStoredChatSnapshot({
	workspaceId,
	sessionId,
	kind,
	openedAt: openedAtProp,
}: {
	workspaceId: string | null;
	sessionId: string | null;
	kind: SessionTabKind | null;
	/** When the open started, if before this mount: reads made since then count as this open's. */
	openedAt?: number;
}): StoredChat {
	const asked = workspaceId !== null && kind !== "terminal";
	const knownChat = kind === "chat" && sessionId !== null;
	const chats = useQuery({
		...storedChatsQuery(workspaceId),
		enabled: asked && !knownChat,
	});
	const queryClient = useQueryClient();
	useQuery({
		...newestPageQuery(workspaceId),
		enabled: asked && sessionId === null,
	});
	const { storedId, isChat } = storedChatTarget({
		sessionId,
		knownChat,
		asked,
		listedChats: chats.data,
	});
	const [mountedAt] = useState(Date.now);
	const openedAt = useContext(LoadClockContext) ?? openedAtProp ?? mountedAt;
	const newestPage = () => {
		const query = newestPageQuery(workspaceId);
		return reusesNewestPage(queryClient.getQueryState(query.queryKey), openedAt)
			? queryClient.fetchQuery(query).catch(() => null)
			: Promise.resolve(null);
	};
	const snapshot = useQuery({
		...storedSnapshotQuery(storedId, newestPage, queryClient),
		enabled: storedId !== null,
		refetchOnMount: (query) =>
			refetchStoredOnMount(query.state.dataUpdatedAt, openedAt),
	});
	const loadOlder = useCallback(
		() =>
			loadOlderRows(queryClient, storedSnapshotKey(storedId), (id) =>
				storedPages(id),
			),
		[queryClient, storedId],
	);
	const failing = !asked
		? null
		: !knownChat && neverLoaded(chats)
			? chats
			: storedId !== null && (neverLoaded(snapshot) || snapshot.isError)
				? snapshot
				: null;
	const refetch = failing?.refetch;
	const retry = useCallback(() => void refetch?.(), [refetch]);
	const stored = storedId ? snapshot.data : undefined;
	const bodies = useStoredItemBodies(apiClient, storedId);
	return {
		sessionId: storedId,
		isChat,
		snapshot: stored?.snapshot ?? null,
		truncated: stored?.truncated === true,
		hasOlder: stored?.hasOlder === true,
		loadOlder,
		bodies,
		loading: chats.isLoading || (storedId !== null && snapshot.isLoading),
		failed: failing !== null,
		retrying: failing?.isFetching ?? false,
		retry,
	};
}
