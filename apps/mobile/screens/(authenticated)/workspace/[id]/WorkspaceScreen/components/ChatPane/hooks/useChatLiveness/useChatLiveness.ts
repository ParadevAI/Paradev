import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { SessionCheck } from "../useSessionCheck";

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

const FAILED_RECHECK_MS = 2_000;

/** The box's answer for one chat, as desktop's useChatSessionLiveness asks it; `check` is undefined while unanswered. */
export function useChatLiveness({ request, ask }: SessionCheck): {
	check: ChatLiveness | undefined;
	checking: boolean;
	checkedAt: number;
	recheck: () => void;
} {
	const queryClient = useQueryClient();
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
	return {
		check: query.isSuccess ? query.data : undefined,
		checking: query.isFetching || !query.isSuccess,
		checkedAt: query.dataUpdatedAt,
		recheck,
	};
}
