import { loadStoredChat, type SessionSnapshot } from "@superset/chat/core";
import { useQuery } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { neverLoaded } from "@/lib/query";
import { apiClient } from "@/lib/trpc/client";
import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { storedChatTarget } from "./utils/storedChatTarget";

const PAGE_SIZE = 1000;
const STALE_MS = 60_000;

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
		queryKey: ["cloud", "chatHistory", "ofWorkspace", workspaceId],
		queryFn: async () => {
			const at = Date.now();
			console.log(`[asleep-debug] ofWorkspace start ${workspaceId}`);
			const chats = await apiClient.chatHistory.ofWorkspace.query({
				workspaceId: workspaceId as string,
			});
			console.log(
				`[asleep-debug] ofWorkspace done ${Date.now() - at}ms ${chats.length} chats`,
			);
			return chats;
		},
		enabled: asked && !knownChat,
		staleTime: STALE_MS,
		retry: false,
	});
	const { storedId, isChat } = storedChatTarget({
		sessionId,
		knownChat,
		asked,
		listedChats: chats.data,
	});
	const snapshot = useQuery({
		queryKey: ["cloud", "chatHistory", "snapshot", storedId],
		queryFn: async () => {
			const id = storedId as string;
			const at = Date.now();
			console.log(`[asleep-debug] events start ${id}`);
			const result = await loadStoredChat(id, (beforeSeq) =>
				apiClient.chatHistory.events.query({
					chatSessionId: id,
					latest: true,
					beforeSeq,
					limit: PAGE_SIZE,
				}),
			).catch((error: unknown) => {
				// A chat the database never got a copy of.
				if (
					error instanceof TRPCClientError &&
					error.data?.code === "NOT_FOUND"
				)
					return null;
				console.log(`[asleep-debug] events error ${String(error)}`);
				throw error;
			});
			console.log(
				`[asleep-debug] events done ${Date.now() - at}ms ${result?.snapshot.items.size ?? "null"} items`,
			);
			return result;
		},
		enabled: storedId !== null,
		staleTime: STALE_MS,
		// A box that syncs pushes a running chat as it goes, so its copy can be behind within the minute.
		refetchOnMount: (query) => (query.state.data ? "always" : true),
		retry: false,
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
