import { db } from "@superset/db/client";
import { chatsHelpers, chatsJobs, chatsSessions } from "@superset/db/schema";
import { and, eq, lt, ne, or, sql } from "drizzle-orm";
import type { TurnDeps } from "./engine";
import { endLostHelpers, HELPER_CLAIM_MS } from "./helpers";
import { scheduleIdleStop } from "./idle-stop";
import { checkJob, endJob } from "./job-watch";

/** Longer than a watcher waits between two checks: a job this far past its time, or its end, has none. */
const WATCH_LOST_MS = 10 * 60_000;

const nowOf = (deps: Pick<TurnDeps, "now">) => deps.now?.() ?? new Date();

const logged = (what: string) => (error: unknown) =>
	console.error(`[chats] lost work: ${what}:`, error);

async function endHelpersOfLostRuns(deps: TurnDeps, now: Date) {
	const devs = await db
		.selectDistinct({ agentId: chatsSessions.agentId })
		.from(chatsHelpers)
		.innerJoin(chatsSessions, eq(chatsSessions.id, chatsHelpers.sessionId))
		.where(
			and(
				eq(chatsHelpers.status, "running"),
				lt(chatsHelpers.startedAt, new Date(now.getTime() - HELPER_CLAIM_MS)),
			),
		);
	await Promise.all(
		devs.map(async ({ agentId }) => {
			if ((await endLostHelpers(deps, agentId)) === 0) return;
			if (await deps.boxes.status(agentId))
				await scheduleIdleStop(deps, agentId);
		}),
	);
}

async function endUnwatchedJobs(deps: TurnDeps, now: Date) {
	const before = new Date(now.getTime() - WATCH_LOST_MS);
	const jobs = await db
		.select({ id: chatsJobs.id, agentId: chatsJobs.agentId })
		.from(chatsJobs)
		.where(
			or(
				and(
					eq(chatsJobs.status, "running"),
					lt(
						sql`${chatsJobs.startedAt} + coalesce(${chatsJobs.lifeMs}, 0) * interval '1 millisecond'`,
						before,
					),
				),
				and(ne(chatsJobs.status, "running"), lt(chatsJobs.endedAt, before)),
			),
		);
	await Promise.all(
		jobs.map(async ({ id, agentId }) => {
			if ((await checkJob(deps, agentId, id)) === "ended")
				await endJob(deps, agentId, id);
		}),
	);
}

/**
 * Helpers, commands and monitors of every Dev whose run was lost: nothing
 * else would end them, and one that stays running keeps its Dev's box up.
 */
export async function endLostWork(deps: TurnDeps): Promise<void> {
	const now = nowOf(deps);
	await Promise.all([
		endHelpersOfLostRuns(deps, now).catch(logged("helpers not ended")),
		endUnwatchedJobs(deps, now).catch(logged("jobs not ended")),
	]);
}
