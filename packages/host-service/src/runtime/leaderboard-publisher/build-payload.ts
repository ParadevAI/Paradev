import type { HostDb } from "../../db";
import type { LeaderboardPayload } from "../../trpc/router/usage/history/leaderboard-days";
import {
	leaderboardPayloadRunOptions,
	leaderboardPayloadTaskInput,
} from "../../trpc/router/usage/leaderboard-payload";
import { leaderboardPayloadTask } from "../../workers/tasks/usage";
import { getUsageWorkerPool } from "../../workers/usage-worker-pool";

export function buildLeaderboardPayload(
	db: HostDb,
	days: number,
): Promise<LeaderboardPayload> {
	return getUsageWorkerPool().run(
		leaderboardPayloadTask,
		leaderboardPayloadTaskInput(db, days),
		leaderboardPayloadRunOptions(days),
	);
}
