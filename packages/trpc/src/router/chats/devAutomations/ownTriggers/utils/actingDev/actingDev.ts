import { db } from "@superset/db/client";
import { chatsAgents, chatsTurns } from "@superset/db/schema";
import { eq } from "drizzle-orm";
import { checkDevRuns } from "../../../../../automation/devTarget";
import { writersOfTaken } from "../../../../threads/messageSteering";
import type { BoxClaims } from "../../../../turns/box-auth";
import { lendersOf } from "../../../utils/lentAccount";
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

const ASK_WHEN_DONE =
	"Triggers cannot be changed while you work on the task. Tell the person who asked for it, and that they can ask again when the task is done";

/**
 * Refuses a change from work no person started: an event's text must not set
 * up more triggers. Also one in a turn that took another person's message: it
 * would use the account of the person the turn is for.
 */
async function assertPersonStarted(claims: BoxClaims) {
	const [turn] = await db
		.select({
			startedBy: chatsTurns.startedBy,
			superseded: chatsTurns.superseded,
		})
		.from(chatsTurns)
		.where(eq(chatsTurns.id, claims.turnId));
	const writers = await writersOfTaken(claims.turnId);
	if (!turn || !PERSON_STARTED.has(turn.startedBy)) {
		throw refused(
			403,
			"not_a_person",
			writers.length > 0
				? ASK_WHEN_DONE
				: "You can add or change triggers only when a person's message started your turn",
		);
	}
	if (writers.some((writer) => writer !== claims.userId))
		throw refused(403, "not_a_person", ASK_WHEN_DONE);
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
	/** For a group's Dev: whose accounts it uses in the apps members turned on for it, before the asker's. */
	lenders: ReadonlyMap<string, string>;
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

export async function withAccount(
	dev: { organizationId: string; ownerUserId: string | null },
	claims: BoxClaims,
): Promise<ActingDev> {
	const accountUserId = dev.ownerUserId ?? claims.userId;
	if (!accountUserId)
		throw refused(403, "no_person", "This turn acts for nobody");
	const lenders = await lendersOf({
		id: claims.agentId,
		ownerUserId: dev.ownerUserId,
	});
	return { ...dev, accountUserId, lenders };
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
