import type { ChatTransport } from "@superset/chat/client";
import type { ReadSession } from "@superset/chat/react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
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
	/** Null while the chat has no host to ask. */
	transport: Pick<ChatTransport, "getSession"> | null;
	hostUrl: string | null;
	sessionId: string | null;
	connection: number;
}): {
	check: ChatLiveness | undefined;
	checking: boolean;
	checkedAt: number;
	recheck: () => void;
	read: ReadSession | undefined;
} {
	const queryClient = useQueryClient();
	const request = useMemo(
		() => ({
			queryKey: [LIVENESS_KEY, hostUrl, sessionId, connection],
			retry: false,
		}),
		[hostUrl, sessionId, connection],
	);
	const ask = useMemo(
		() =>
			transport && sessionId !== null
				? (signal?: AbortSignal) =>
						transport.getSession({ sessionId }, { signal })
				: null,
		[transport, sessionId],
	);
	const query = useQuery({
		...request,
		queryFn: ask ? () => ask() : skipToken,
		staleTime: 5_000,
		refetchOnMount: "always",
		refetchInterval: (query) =>
			query.state.status === "error" ? FAILED_RECHECK_MS : false,
	});
	const recheck = useCallback(() => {
		void queryClient.invalidateQueries({ queryKey: request.queryKey });
	}, [queryClient, request]);
	const read = useMemo(
		(): ReadSession | undefined =>
			ask
				? (signal, underWay) => {
						let sent = underWay;
						signal?.addEventListener(
							"abort",
							() =>
								void queryClient.cancelQueries(
									{ queryKey: request.queryKey, exact: true },
									{ revert: false },
								),
							{ once: true },
						);
						return queryClient.fetchQuery({
							...request,
							queryFn: () => {
								const answer = sent ?? ask(signal);
								sent = undefined;
								return answer;
							},
							staleTime: 0,
						});
					}
				: undefined,
		[queryClient, request, ask],
	);
	return {
		check: query.isSuccess ? query.data : undefined,
		checking: sessionId !== null && (query.isFetching || !query.isSuccess),
		checkedAt: query.dataUpdatedAt,
		recheck,
		read,
	};
}
