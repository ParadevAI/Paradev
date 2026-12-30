import type { ChatTransport } from "@superset/chat/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

export interface ChatLiveness {
	live: boolean;
	lastError?: string;
	session: {
		harness: string;
		harnessSessionId: string | null;
		agentConfigId?: string | null;
		closedByUser?: boolean | null;
	} | null;
}

const LIVENESS_KEY = "chat-liveness";
const FAILED_RECHECK_MS = 2_000;

/**
 * The box's answer for one chat, as desktop's useChatSessionLiveness asks it; `check` is undefined while unanswered.
 * This is the only `getSession` of an open: useChatSession reads its state from the outline and the stream.
 * `connection` changes when the box comes back from a wake, so an answer from before it is not used, as desktop keys its check on the connection.
 */
export function useChatLiveness({
	transport,
	hostUrl,
	sessionId,
	connection,
}: {
	transport: Pick<ChatTransport, "getSession">;
	hostUrl: string;
	sessionId: string | null;
	connection: number;
}): {
	check: ChatLiveness | undefined;
	checking: boolean;
	checkedAt: number;
	recheck: () => void;
} {
	const queryClient = useQueryClient();
	const query = useQuery({
		queryKey: [LIVENESS_KEY, hostUrl, sessionId, connection],
		enabled: sessionId !== null,
		queryFn: () =>
			transport.getSession({
				sessionId: sessionId as string,
			}),
		staleTime: 5_000,
		refetchOnMount: "always",
		refetchInterval: (query) =>
			query.state.status === "error" ? FAILED_RECHECK_MS : false,
		retry: false,
	});
	const recheck = useCallback(() => {
		void queryClient.invalidateQueries({
			queryKey: [LIVENESS_KEY, hostUrl, sessionId, connection],
		});
	}, [queryClient, hostUrl, sessionId, connection]);
	return {
		check: query.isSuccess ? query.data : undefined,
		checking: sessionId !== null && (query.isFetching || !query.isSuccess),
		checkedAt: query.dataUpdatedAt,
		recheck,
	};
}
