import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { getChatTransport } from "@/lib/chat";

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
 * `connection` changes when the box wakes or the chat's stream opens again after a drop, so an answer from before it is not used, as desktop keys its check on the connection.
 */
export function useChatLiveness(
	hostUrl: string | null,
	sessionId: string | null,
	connection: number,
): {
	check: ChatLiveness | undefined;
	checking: boolean;
	checkedAt: number;
	recheck: () => void;
} {
	const queryClient = useQueryClient();
	const query = useQuery({
		queryKey: [LIVENESS_KEY, hostUrl, sessionId, connection],
		enabled: hostUrl !== null && sessionId !== null,
		queryFn: () =>
			getChatTransport(hostUrl as string).getSession({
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
