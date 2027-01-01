import type { ChatTransport } from "@superset/chat/client";
import type { ReadSession } from "@superset/chat/react";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

const LIVENESS_KEY = "chat-liveness";

export interface SessionCheck {
	request: { queryKey: readonly unknown[]; retry: false };
	/** Null while there is no host or chat to ask for. */
	ask: ((signal?: AbortSignal) => ReturnType<ReadSession>) | null;
	/** Sends the check, or joins the one on its way: given to useChatSession, an open asks the box once. */
	read: ReadSession | undefined;
}

/**
 * The request behind useChatLiveness. Call useChatSession with `read` before useChatLiveness,
 * so that an open sends the check with the chat's time limit and the liveness joins it.
 * `connection` changes when the box wakes or the chat's stream opens again after a drop, so an answer from before it is not used, as desktop keys its check on the connection.
 */
export function useSessionCheck({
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
}): SessionCheck {
	const queryClient = useQueryClient();
	return useMemo(() => {
		const request = {
			queryKey: [LIVENESS_KEY, hostUrl, sessionId, connection],
			retry: false as const,
		};
		if (!transport || sessionId === null)
			return { request, ask: null, read: undefined };
		const ask = (signal?: AbortSignal) =>
			transport.getSession({ sessionId }, { signal });
		const read: ReadSession = (signal, underWay) => {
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
		};
		return { request, ask, read };
	}, [queryClient, transport, hostUrl, sessionId, connection]);
}
