import { db } from "@superset/db/client";
import { chatsAgents } from "@superset/db/schema";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";

/** The claim of one server to wake or create a Dev's box. Other servers wait for that box, or for the claim to end. */
export interface WakeLeases {
	/** When the claim ends, if this server took it; null while another server holds it. */
	take(agentId: string, ms: number): Promise<Date | null>;
	/** Ends the claim taken until `until`. A claim that another server took since stays. */
	release(agentId: string, until: Date): Promise<void>;
}

export const dbWakeLeases: WakeLeases = {
	async take(agentId, ms) {
		const [taken] = await db
			.update(chatsAgents)
			.set({
				boxWakeUntil: sql`date_trunc('milliseconds', now()) + make_interval(secs => ${ms / 1000})`,
			})
			.where(
				and(
					eq(chatsAgents.id, agentId),
					or(
						isNull(chatsAgents.boxWakeUntil),
						lt(chatsAgents.boxWakeUntil, sql`now()`),
					),
				),
			)
			.returning({ until: chatsAgents.boxWakeUntil });
		if (taken?.until) return taken.until;
		const [agent] = await db
			.select({ id: chatsAgents.id })
			.from(chatsAgents)
			.where(eq(chatsAgents.id, agentId));
		if (!agent) throw new Error("the Dev is gone");
		return null;
	},

	async release(agentId, until) {
		await db
			.update(chatsAgents)
			.set({ boxWakeUntil: null })
			.where(
				and(eq(chatsAgents.id, agentId), eq(chatsAgents.boxWakeUntil, until)),
			);
	},
};

const FIRST_WAIT_MS = 1_000;
const LONGEST_WAIT = 5;

/** How long a server waits, after so many checks, before it checks again a box that another server wakes. */
export const wakeWaitMs = (checks: number, firstMs = FIRST_WAIT_MS) =>
	firstMs * Math.min(checks + 1, LONGEST_WAIT);
