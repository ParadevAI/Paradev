import { db } from "@superset/db/client";
import { chatsAgents } from "@superset/db/schema";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { TurnDeps } from "../engine";

/** A waiting run this long past its wake time was lost: the next idle stop gets a new one. */
const RUN_LOST_MS = 5 * 60_000;
/** Past the idle timeout, so the check at that time finds the Dev idle for long enough. */
const SLACK_MS = 1_000;

const nowOf = (deps: Pick<TurnDeps, "now">) => deps.now?.() ?? new Date();

/** Records that a run waits until `at`; false when another run waits already. `retried`: this run may have recorded `at` before. */
async function claimWait(
	deps: TurnDeps,
	agentId: string,
	at: Date,
	retried = false,
): Promise<boolean> {
	const lost = new Date(nowOf(deps).getTime() - RUN_LOST_MS);
	const claimed = await db
		.update(chatsAgents)
		.set({ idleStopAt: at })
		.where(
			and(
				eq(chatsAgents.id, agentId),
				or(
					isNull(chatsAgents.idleStopAt),
					lt(chatsAgents.idleStopAt, lost),
					retried ? eq(chatsAgents.idleStopAt, at) : undefined,
				),
			),
		)
		.returning({ id: chatsAgents.id });
	return claimed.length > 0;
}

const endWait = (agentId: string, at: Date) =>
	db
		.update(chatsAgents)
		.set({ idleStopAt: null })
		.where(and(eq(chatsAgents.id, agentId), eq(chatsAgents.idleStopAt, at)));

/**
 * The Dev worked until now: its box stops once it is idle for the idle
 * timeout. A run that waits already reads the Dev's last work when it wakes,
 * so only a Dev with no such run gets one.
 */
export async function scheduleIdleStop(
	deps: TurnDeps,
	agentId: string,
): Promise<void> {
	const at = new Date(nowOf(deps).getTime() + deps.idleTimeoutMs + SLACK_MS);
	if (!(await claimWait(deps, agentId, at))) return;
	try {
		await deps.turnRuns.idleStop(agentId, at);
	} catch (error) {
		await endWait(agentId, at).catch(() => {});
		throw error;
	}
}

/**
 * The waiting run's time came: stops the box, or gives the time to wake at
 * next when the Dev worked since. Null ends the run: the box stopped, or the
 * Dev works now and that work's end schedules the stop again. The wait ends
 * before the check, so work that ends during it starts a new run.
 */
export async function idleStopDue(
	deps: TurnDeps,
	{
		agentId,
		at,
		stop,
		retried,
	}: {
		agentId: string;
		at: Date;
		stop: (deps: TurnDeps, agentId: string) => Promise<boolean>;
		retried?: boolean;
	},
): Promise<Date | null> {
	await endWait(agentId, at);
	if (await stop(deps, agentId)) return null;
	const [agent] = await db
		.select({
			status: chatsAgents.status,
			lastActiveAt: chatsAgents.lastActiveAt,
		})
		.from(chatsAgents)
		.where(eq(chatsAgents.id, agentId));
	if (agent?.status !== "idle" || !agent.lastActiveAt) return null;
	const next = new Date(
		agent.lastActiveAt.getTime() + deps.idleTimeoutMs + SLACK_MS,
	);
	if (next <= nowOf(deps)) return null;
	return (await claimWait(deps, agentId, next, retried)) ? next : null;
}
