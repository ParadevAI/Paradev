import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { apiClient } from "@/lib/trpc/client";
import { logChatTiming } from "../useChatTimingLog";

const NO_CHATS: ReadonlySet<string> = new Set();

/** A cloud workspace's chats as the API keeps them, newest first. */
export function storedChatsQuery(workspaceId: string | null) {
	return {
		queryKey: ["cloud", "chatHistory", "ofWorkspace", workspaceId],
		queryFn: () => {
			if (__DEV__) logChatTiming("request ofWorkspace sent", null);
			return apiClient.chatHistory.ofWorkspace.query(
				{ workspaceId: workspaceId as string },
				{ context: { skipBatch: true } },
			);
		},
		staleTime: 60_000,
		retry: false,
	};
}

/** The ids of a cloud workspace's stored chats: null while the API has not answered, none for a computer's workspace or a failed answer. */
export function useStoredChats(
	workspaceId: string | null,
): ReadonlySet<string> | null {
	const chats = useQuery({
		...storedChatsQuery(workspaceId),
		enabled: workspaceId !== null,
	});
	const data = chats.data;
	const ids = useMemo(
		() => (data ? new Set(data.map((chat) => chat.id)) : null),
		[data],
	);
	if (workspaceId === null || chats.isError) return NO_CHATS;
	return ids;
}
