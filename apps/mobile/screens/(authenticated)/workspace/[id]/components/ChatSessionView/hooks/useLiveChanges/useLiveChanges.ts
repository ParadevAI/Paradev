import { type TurnChangeTotals, turnChangeTotals } from "@superset/chat/core";
import {
	type ChatTurn,
	useTurnChanges,
} from "../../../../hooks/useTurnChanges";
import { useThrottledRefresh } from "./hooks/useThrottledRefresh";

const REFRESH_MS = 3_000;

/**
 * What the running turn has changed so far, as desktop's chip counts it, read
 * again as the agent's tool calls finish. Null when there is nothing to show.
 */
export function useLiveChanges({
	workspaceId,
	hostUrl,
	turn,
	settledTools,
}: {
	workspaceId: string;
	hostUrl: string;
	turn: ChatTurn | null;
	/** How many of the turn's tool calls have finished: more means the files can have changed. */
	settledTools: number;
}): TurnChangeTotals | null {
	const { data, isError, refetch } = useTurnChanges({
		workspaceId,
		hostUrl,
		turn,
		reader: "chat",
	});
	useThrottledRefresh(turn ? settledTools : 0, refetch, REFRESH_MS);
	return turn && !isError ? turnChangeTotals(data) : null;
}
