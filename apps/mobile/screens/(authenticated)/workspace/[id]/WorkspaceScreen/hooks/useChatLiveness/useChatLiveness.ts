import { useQuery } from "@tanstack/react-query";
import { getChatTransport } from "@/lib/chat";
import type { ChatLiveness } from "../../utils/unlistedChat";

const FAILED_RECHECK_MS = 2_000;

/** The box's answer for one chat, as desktop's useChatSessionLiveness asks it; undefined while unanswered. */
export function useChatLiveness(
	hostUrl: string | null,
	sessionId: string | null,
): ChatLiveness | undefined {
	const query = useQuery({
		queryKey: ["chat-liveness", hostUrl, sessionId],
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
	return query.isSuccess ? query.data : undefined;
}
