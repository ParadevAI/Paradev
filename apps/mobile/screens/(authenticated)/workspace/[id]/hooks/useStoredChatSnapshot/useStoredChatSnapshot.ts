import type { SessionSnapshot } from "@superset/chat/core";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/trpc/client";
import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { storedChatSnapshot } from "./utils/storedChatSnapshot";

const STORED_EVENTS = 500;
const STALE_MS = 60_000;
const SYNC_STALE_MS = 30 * 60_000;

const neverLoaded = (query: { data: unknown; errorUpdateCount: number }) =>
	query.data === undefined && query.errorUpdateCount > 0;

export interface StoredChat {
	sessionId: string | null;
	/** The session is a chat, whether or not the database has a copy of it. */
	isChat: boolean;
	snapshot: SessionSnapshot | null;
	loading: boolean;
	failed: boolean;
	retrying: boolean;
	retry: () => void;
}

/**
 * A session of unknown kind is looked up in the API's list first: a terminal
 * id is refused by `chatHistory.events`. A null `sessionId` takes the newest
 * listed chat. With `fetch` off it reads only what an earlier call left in
 * the cache.
 */
export function useStoredChatSnapshot({
	workspaceId,
	sessionId,
	kind,
	fetch,
}: {
	workspaceId: string | null;
	sessionId: string | null;
	kind: SessionTabKind | null;
	fetch: boolean;
}): StoredChat {
	const asked = fetch && workspaceId !== null && kind !== "terminal";
	const sync = useQuery({
		queryKey: ["cloud", "chatHistory", "syncEnabled"],
		queryFn: () => apiClient.chatHistory.syncEnabled.query(),
		enabled: asked,
		staleTime: SYNC_STALE_MS,
		retry: false,
	});
	const syncing = sync.data?.enabled === true;
	const knownChat = kind === "chat" && sessionId !== null;
	const chats = useQuery({
		queryKey: ["cloud", "chatHistory", "ofWorkspace", workspaceId],
		queryFn: () =>
			apiClient.chatHistory.ofWorkspace.query({
				workspaceId: workspaceId as string,
			}),
		enabled: asked && syncing && !knownChat,
		staleTime: STALE_MS,
		retry: false,
	});
	const storedId =
		workspaceId === null || kind === "terminal"
			? null
			: knownChat
				? sessionId
				: sessionId
					? chats.data?.some((chat) => chat.id === sessionId)
						? sessionId
						: null
					: (chats.data?.[0]?.id ?? null);
	const snapshot = useQuery({
		queryKey: ["cloud", "chatHistory", "snapshot", storedId],
		queryFn: async () => {
			const page = await apiClient.chatHistory.events.query({
				chatSessionId: storedId as string,
				latest: true,
				limit: STORED_EVENTS,
			});
			return storedChatSnapshot(storedId as string, page.epoch, page.events);
		},
		enabled: asked && syncing && storedId !== null,
		staleTime: STALE_MS,
		retry: false,
	});
	const failing = !asked
		? null
		: neverLoaded(sync)
			? sync
			: !knownChat && neverLoaded(chats)
				? chats
				: neverLoaded(snapshot)
					? snapshot
					: null;
	return {
		sessionId: storedId,
		isChat: storedId !== null,
		snapshot: storedId ? (snapshot.data ?? null) : null,
		loading:
			sync.isLoading ||
			chats.isLoading ||
			(storedId !== null && snapshot.isLoading),
		failed: failing !== null,
		retrying: failing?.isFetching ?? false,
		retry: () => void failing?.refetch(),
	};
}
