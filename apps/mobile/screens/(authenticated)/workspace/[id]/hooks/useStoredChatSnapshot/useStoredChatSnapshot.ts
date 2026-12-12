import { loadStoredChat, type SessionSnapshot } from "@superset/chat/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useContext, useState } from "react";
import { neverLoaded } from "@/lib/query";
import { apiClient } from "@/lib/trpc/client";
import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { logChatTiming } from "../useChatTimingLog";
import { LoadClockContext } from "../useLoadClock";
import { storedChatsQuery } from "../useStoredChats";
import { refetchStoredOnMount } from "./utils/refetchStoredOnMount";
import { newestStoredChat, storedChatTarget } from "./utils/storedChatTarget";

const PAGE_SIZE = 1000;
const STALE_MS = 60_000;

function storedSnapshotQuery(storedId: string | null) {
	return {
		queryKey: ["cloud", "chatHistory", "snapshot", storedId],
		queryFn: () => {
			const id = storedId as string;
			return loadStoredChat(id, (beforeSeq) => {
				if (__DEV__)
					logChatTiming(`request events sent beforeSeq=${beforeSeq}`, null);
				return apiClient.chatHistory.events.query(
					{ chatSessionId: id, latest: true, beforeSeq, limit: PAGE_SIZE },
					{ context: { skipBatch: true } },
				);
			})
				.then((stored) => {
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
					)
						return null;
					throw error;
				});
		},
		staleTime: STALE_MS,
		retry: false,
	};
}

export interface StoredChat {
	sessionId: string | null;
	/** The session is a chat, whether or not the database has a copy of it. */
	isChat: boolean;
	snapshot: SessionSnapshot | null;
	/** More history than was loaded: only the newest part shows. */
	truncated: boolean;
	loading: boolean;
	failed: boolean;
	retrying: boolean;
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
}: {
	workspaceId: string | null;
	sessionId: string | null;
	kind: SessionTabKind | null;
}): StoredChat {
	const asked = workspaceId !== null && kind !== "terminal";
	const knownChat = kind === "chat" && sessionId !== null;
	const chats = useQuery({
		...storedChatsQuery(workspaceId),
		enabled: asked && !knownChat,
	});
	const queryClient = useQueryClient();
	useQuery({
		queryKey: ["cloud", "chatHistory", "newest", workspaceId],
		queryFn: async () => {
			const listed = await queryClient.fetchQuery(
				storedChatsQuery(workspaceId),
			);
			const newest = newestStoredChat(listed);
			if (newest) void queryClient.prefetchQuery(storedSnapshotQuery(newest));
			return newest;
		},
		enabled: asked && sessionId === null,
		staleTime: STALE_MS,
		retry: false,
	});
	const { storedId, isChat } = storedChatTarget({
		sessionId,
		knownChat,
		asked,
		listedChats: chats.data,
	});
	const [mountedAt] = useState(Date.now);
	const openedAt = useContext(LoadClockContext) ?? mountedAt;
	const snapshot = useQuery({
		...storedSnapshotQuery(storedId),
		enabled: storedId !== null,
		refetchOnMount: (query) =>
			refetchStoredOnMount(query.state.dataUpdatedAt, openedAt),
	});
	const failing = !asked
		? null
		: !knownChat && neverLoaded(chats)
			? chats
			: neverLoaded(snapshot)
				? snapshot
				: null;
	const stored = storedId ? snapshot.data : undefined;
	return {
		sessionId: storedId,
		isChat,
		snapshot: stored?.snapshot ?? null,
		truncated: stored?.truncated === true,
		loading: chats.isLoading || (storedId !== null && snapshot.isLoading),
		failed: failing !== null,
		retrying: failing?.isFetching ?? false,
		retry: () => void failing?.refetch(),
	};
}
