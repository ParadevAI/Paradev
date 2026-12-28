import { db } from "@superset/db/client";
import { automations } from "@superset/db/schema";
import {
	TASK_UPDATES,
	TASK_UPDATES_TITLE,
} from "@superset/dev-runtime/triggers";
import { and, between, eq, inArray } from "drizzle-orm";
import type { BoxClaims } from "../../../../turns/box-auth";
import { searchScope } from "../../../../turns/chat-search";
import { messageIdRange } from "../../../../turns/message-id-range";
import { type DevAutomation, devAutomation } from "../../../store";
import type { EventScope } from "../../../triggerEvents";
import { invalid, refused } from "../refusals";

export const ID_MIN = 8;

export const notFound = () =>
	refused(404, "not_found", "You have no such trigger here: list them");

export const idRange = (given: string) => {
	const id = given.toLowerCase();
	if (!/^[0-9a-f-]+$/.test(id) || id.replaceAll("-", "").length < ID_MIN)
		throw invalid(
			`"${given}" is not an id: give it in full or its first ${ID_MIN} characters`,
		);
	return messageIdRange(id);
};

/** The Dev's trigger by its id or how it starts, in the chats whose triggers its turn's chat may see. */
export async function own(
	claims: BoxClaims,
	given: string,
): Promise<DevAutomation> {
	if (given === TASK_UPDATES)
		throw invalid(`${TASK_UPDATES_TITLE} is built in: it cannot be changed`);
	const range = idRange(given);
	if (!range) throw notFound();
	const [found, another] = await db
		.select({ id: automations.id })
		.from(automations)
		.where(
			and(
				between(automations.id, ...range),
				eq(automations.devAgentId, claims.agentId),
				inArray(automations.devGroupId, await searchScope(claims)),
			),
		)
		.limit(2);
	if (another)
		throw invalid(
			`More than one trigger starts with "${given}": give more of it`,
		);
	const row = found ? await devAutomation(found.id) : null;
	if (!row) throw notFound();
	return row;
}

export const dayStart = () => {
	const day = new Date();
	day.setUTCHours(0, 0, 0, 0);
	return day;
};

export const scopeOf = (
	claims: BoxClaims,
	chatIds: string[],
	triggerIds: string[],
): EventScope => ({
	triggerIds,
	devIds: [claims.agentId],
	chatIds,
	taskUpdates: true,
});
