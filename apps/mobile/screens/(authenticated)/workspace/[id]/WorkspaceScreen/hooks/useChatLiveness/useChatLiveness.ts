import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { getChatTransport } from "@/lib/chat";
import type { ChatLiveness } from "../../utils/unlistedChat";

const LIVENESS_KEY = "chat-liveness";
const FAILED_RECHECK_MS = 2_000;

/** The box's answer for one chat, as desktop's useChatSessionLiveness asks it; `check` is undefined while unanswered. */
export function useChatLiveness(
	hostUrl: string | null,
	sessionId: string | null,
): {
	check: ChatLiveness | undefined;
	checking: boolean;
	checkedAt: number;
	recheck: () => void;
} {
	const queryClient = useQueryClient();
	const query = useQuery({
		queryKey: [LIVENESS_KEY, hostUrl, sessionId],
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
			queryKey: [LIVENESS_KEY, hostUrl, sessionId],
		});
	}, [queryClient, hostUrl, sessionId]);
	return {
		check: query.isSuccess ? query.data : undefined,
		checking: sessionId !== null && (query.isFetching || !query.isSuccess),
		checkedAt: query.dataUpdatedAt,
		recheck,
	};
}
