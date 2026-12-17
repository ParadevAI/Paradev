import { db } from "@superset/db/client";
import {
	chatsAgents,
	type chatsTurnRuntime,
	chatsTurns,
} from "@superset/db/schema";
import { organizations } from "@superset/db/schema/auth";
import { eq } from "drizzle-orm";
import { organizationFlagEnabled } from "../../../lib/feature-flags";

export const LOOP_OUTSIDE_FLAG = "devs-loop-outside";

export type TurnRuntime = (typeof chatsTurnRuntime.enumValues)[number];
export type Flags = Parameters<typeof organizationFlagEnabled>[0];

export async function runtimeForFlag(
	flags: Flags,
	organizationId: string,
): Promise<TurnRuntime> {
	if (process.env.VERCEL_ENV === "preview") {
		const [org] = await db
			.select({ slug: organizations.slug })
			.from(organizations)
			.where(eq(organizations.id, organizationId));
		if (org?.slug.startsWith("bench-fn-")) return "function";
	}
	return (await organizationFlagEnabled(
		flags,
		LOOP_OUTSIDE_FLAG,
		organizationId,
	))
		? "function"
		: "box";
}

/** Read once when a turn is queued; a Dev that is gone runs in the box. */
export async function runtimeForDev(
	flags: Flags,
	agentId: string,
): Promise<TurnRuntime> {
	const [agent] = await db
		.select({ organizationId: chatsAgents.organizationId })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, agentId));
	return agent ? runtimeForFlag(flags, agent.organizationId) : "box";
}

/** What every step of a turn runs on, from the turn's row and never the flag. */
export async function turnRuntime(turnId: string): Promise<TurnRuntime | null> {
	const [turn] = await db
		.select({ runtime: chatsTurns.runtime })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return turn?.runtime ?? null;
}
