import { loadStoredChat, type SessionSnapshot } from "@superset/chat/core";
import { useQuery } from "@tanstack/react-query";
import { neverLoaded } from "@/lib/query";
import { apiClient } from "@/lib/trpc/client";
import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";

const PAGE_SIZE = 1000;
const STALE_MS = 60_000;
const SYNC_STALE_MS = 30 * 60_000;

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
	const sync = useQuery({
		queryKey: ["cloud", "chatHistory", "syncEnabled"],
		queryFn: () => apiClient.chatHistory.syncEnabled.query(),
		enabled: asked,
		staleTime: SYNC_STALE_MS,
		retry: false,
	});
	const syncing = asked && sync.data?.enabled === true;
	const knownChat = kind === "chat" && sessionId !== null;
	const chats = useQuery({
		queryKey: ["cloud", "chatHistory", "ofWorkspace", workspaceId],
		queryFn: () =>
			apiClient.chatHistory.ofWorkspace.query({
				workspaceId: workspaceId as string,
			}),
		enabled: syncing && !knownChat,
		staleTime: STALE_MS,
		retry: false,
	});
	const storedId = !syncing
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
		queryFn: () => {
			const id = storedId as string;
			return loadStoredChat(id, (beforeSeq) =>
				apiClient.chatHistory.events.query({
					chatSessionId: id,
					latest: true,
					beforeSeq,
					limit: PAGE_SIZE,
				}),
			);
		},
		enabled: storedId !== null,
		staleTime: STALE_MS,
		// A box that syncs pushes a running chat as it goes, so its copy can be behind within the minute.
		refetchOnMount: (query) => (query.state.data ? "always" : true),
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
	const stored = storedId ? snapshot.data : undefined;
	return {
		sessionId: storedId,
		isChat: storedId !== null,
		snapshot: stored?.snapshot ?? null,
		truncated: stored?.truncated === true,
		loading:
			sync.isLoading ||
			chats.isLoading ||
			(storedId !== null && snapshot.isLoading),
		failed: failing !== null,
		retrying: failing?.isFetching ?? false,
		retry: () => void failing?.refetch(),
	};
}
