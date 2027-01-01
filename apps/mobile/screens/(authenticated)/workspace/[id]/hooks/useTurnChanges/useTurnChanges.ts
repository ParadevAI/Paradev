import { useQuery } from "@tanstack/react-query";
import { getChatTransport } from "@/lib/chat";

export interface ChatTurn {
	sessionId: string;
	turnId: string;
}

/**
 * What one turn changed, from the host's snapshots of the worktree: null when
 * the turn has none. A review stays on the snapshot it opened with while the
 * chat behind it reads newer ones, and takes a new one when it opens again.
 */
export function useTurnChanges({
	workspaceId,
	hostUrl,
	turn,
	reader,
}: {
	workspaceId: string | null;
	hostUrl: string | null;
	turn: ChatTurn | null;
	reader: "chat" | "review";
}) {
	return useQuery({
		queryKey: [
			"chat-turn-changes",
			workspaceId,
			turn?.sessionId,
			turn?.turnId,
			reader,
		] as const,
		enabled: workspaceId !== null && hostUrl !== null && turn !== null,
		...(reader === "review"
			? { staleTime: Number.POSITIVE_INFINITY, gcTime: 0 }
			: { staleTime: 0 }),
		retry: false,
		networkMode: "always" as const,
		queryFn: () => {
			if (!workspaceId || !hostUrl || !turn)
				throw new Error("Host is not resolved");
			return getChatTransport(hostUrl).getTurnChanges({
				workspaceId,
				...turn,
				live: true,
			});
		},
	});
}
