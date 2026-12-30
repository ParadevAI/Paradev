import type { HostDb } from "../../../db";
import { countAgentPrsByDay } from "./history/agent-prs";

export function leaderboardPayloadTaskInput(db: HostDb, days: number) {
	const nowMs = Date.now();
	return {
		days,
		nowMs,
		agentPrsByDay: countAgentPrsByDay(db, days, new Date(nowMs)),
	};
}

export function leaderboardPayloadRunOptions(days: number) {
	return {
		dedupeKey: `usage-leaderboard-payload:${days}`,
		strategy: "coalesce" as const,
		timeoutMs: 110_000,
	};
}
