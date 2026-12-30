import type { ChatTransport } from "@superset/chat/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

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
 * `read` sends the check, or joins the one on its way: given to useChatSession, an open asks the box once.
 * `connection` changes when the box comes back from a wake, so an answer from before it is not used, as desktop keys its check on the connection.
 */
export function useChatLiveness({
	transport,
	hostUrl,
	sessionId,
	connection,
}: {
	transport: Pick<ChatTransport, "getSession">;
	hostUrl: string | null;
	sessionId: string | null;
	connection: number;
}): {
	check: ChatLiveness | undefined;
	checking: boolean;
	checkedAt: number;
	recheck: () => void;
	read: (() => ReturnType<ChatTransport["getSession"]>) | undefined;
} {
	const queryClient = useQueryClient();
	const request = useMemo(
		() => ({
			queryKey: [LIVENESS_KEY, hostUrl, sessionId, connection],
			queryFn: () => transport.getSession({ sessionId: sessionId as string }),
			retry: false,
		}),
		[transport, hostUrl, sessionId, connection],
	);
	const query = useQuery({
		...request,
		enabled: sessionId !== null,
		staleTime: 5_000,
		refetchOnMount: "always",
		refetchInterval: (query) =>
			query.state.status === "error" ? FAILED_RECHECK_MS : false,
	});
	const recheck = useCallback(() => {
		void queryClient.invalidateQueries({ queryKey: request.queryKey });
	}, [queryClient, request]);
	const read = useCallback(
		() => queryClient.fetchQuery({ ...request, staleTime: 0 }),
		[queryClient, request],
	);
	return {
		check: query.isSuccess ? query.data : undefined,
		checking: sessionId !== null && (query.isFetching || !query.isSuccess),
		checkedAt: query.dataUpdatedAt,
		recheck,
		read: sessionId === null ? undefined : read,
	};
}
