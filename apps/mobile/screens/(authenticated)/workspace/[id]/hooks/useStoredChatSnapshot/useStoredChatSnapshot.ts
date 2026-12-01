import type { SessionSnapshot } from "@superset/chat/core";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/trpc/client";
import { storedChatSnapshot } from "./utils/storedChatSnapshot";

const STORED_EVENTS = 500;
const STALE_MS = 60_000;

export interface StoredChat {
	sessionId: string | null;
	snapshot: SessionSnapshot | null;
	loading: boolean;
}

/**
 * Only a chat the API lists for the workspace is asked for: any other id is a
 * terminal, which `chatHistory.events` refuses. A null `sessionId` takes the
 * newest listed chat. With `fetch` off it reads only what an earlier call left
 * in the cache.
 */
export function useStoredChatSnapshot({
	workspaceId,
	sessionId,
	fetch,
}: {
	workspaceId: string | null;
	sessionId: string | null;
	fetch: boolean;
}): StoredChat {
	const chats = useQuery({
		queryKey: ["cloud", "chatHistory", "ofWorkspace", workspaceId],
		queryFn: () =>
			apiClient.chatHistory.ofWorkspace.query({
				workspaceId: workspaceId as string,
			}),
		enabled: fetch && workspaceId !== null,
		staleTime: STALE_MS,
		retry: false,
	});
	const storedId = sessionId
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
		enabled: fetch && storedId !== null,
		staleTime: STALE_MS,
		retry: false,
	});
	return {
		sessionId: storedId,
		snapshot: storedId ? (snapshot.data ?? null) : null,
		loading: chats.isLoading || (storedId !== null && snapshot.isLoading),
	};
}
