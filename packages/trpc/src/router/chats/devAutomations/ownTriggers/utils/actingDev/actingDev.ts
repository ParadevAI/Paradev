import { db } from "@superset/db/client";
import { chatsAgents, chatsTurns } from "@superset/db/schema";
import { eq } from "drizzle-orm";
import { checkDevRuns } from "../../../../../automation/devTarget";
import { tookEvents } from "../../../../threads/eventQueue";
import type { BoxClaims } from "../../../../turns/box-auth";
import { refused } from "../refusals";

/** The turns a person started. A task's turn may come from a Dev, so it is not one. */
const PERSON_STARTED: ReadonlySet<string> = new Set([
	"message",
	"answer",
	"task_comment",
]);

const RUN_REFUSAL = {
	NOT_FOUND: 404,
	FORBIDDEN: 403,
	PRECONDITION_FAILED: 409,
} as const;

/** Refuses a change from work no person started: an event's text must not set up more triggers. */
async function assertPersonStarted(claims: BoxClaims) {
	const [turn] = await db
		.select({
			startedBy: chatsTurns.startedBy,
			superseded: chatsTurns.superseded,
		})
		.from(chatsTurns)
		.where(eq(chatsTurns.id, claims.turnId));
	if (!turn || !PERSON_STARTED.has(turn.startedBy)) {
		throw refused(
			403,
			"not_a_person",
			"You can add or change triggers only when a person's message started your turn",
		);
	}
	if (await tookEvents(claims.turnId))
		throw refused(
			403,
			"has_events",
			"This turn also has trigger events, whose text must not change triggers: ask the person to say it again, and do it in the turn their message starts",
		);
	if (turn.superseded)
		throw refused(
			409,
			"not_a_reply",
			"This turn was replaced by a newer message",
		);
}

export interface ActingDev {
	organizationId: string;
	ownerUserId: string | null;
	/** Whose connected accounts its triggers use: its owner's, or the person's who asked a group's Dev. */
	accountUserId: string;
}

export async function changingDev(claims: BoxClaims): Promise<ActingDev> {
	await assertPersonStarted(claims);
	const dev = await checkDevRuns({
		devAgentId: claims.agentId,
		devGroupId: claims.groupId,
	});
	if (!dev.ok)
		throw refused(RUN_REFUSAL[dev.code], dev.code.toLowerCase(), dev.message);
	return withAccount(dev, claims);
}

export function withAccount(
	dev: { organizationId: string; ownerUserId: string | null },
	claims: BoxClaims,
): ActingDev {
	const accountUserId = dev.ownerUserId ?? claims.userId;
	if (!accountUserId)
		throw refused(403, "no_person", "This turn acts for nobody");
	return { ...dev, accountUserId };
}

export async function readingDev(claims: BoxClaims) {
	const [dev] = await db
		.select({
			organizationId: chatsAgents.organizationId,
			ownerUserId: chatsAgents.ownerUserId,
		})
		.from(chatsAgents)
		.where(eq(chatsAgents.id, claims.agentId));
	if (!dev) throw refused(404, "not_found", "Dev not found");
	return dev;
}
