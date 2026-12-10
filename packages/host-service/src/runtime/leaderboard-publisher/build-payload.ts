import type { HostDb } from "../../db";
import { countAgentPrsByDay } from "../../trpc/router/usage/history/agent-prs";
import type { LeaderboardPayload } from "../../trpc/router/usage/history/leaderboard-days";
import { leaderboardPayloadTask } from "../../workers/tasks/usage";
import { getUsageWorkerPool } from "../../workers/usage-worker-pool";

export function buildLeaderboardPayload(
	db: HostDb,
	days: number,
): Promise<LeaderboardPayload> {
	const nowMs = Date.now();
	return getUsageWorkerPool().run(
		leaderboardPayloadTask,
		{
			days,
			nowMs,
			agentPrsByDay: countAgentPrsByDay(db, days, new Date(nowMs)),
		},
		{
			dedupeKey: `usage-leaderboard-payload:${days}`,
			strategy: "coalesce",
			timeoutMs: 110_000,
		},
	);
}
