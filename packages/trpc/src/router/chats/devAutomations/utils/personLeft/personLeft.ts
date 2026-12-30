import { db } from "@superset/db/client";
import {
	automations,
	automationTriggers,
	chatsAgents,
	chatsGroupMembers,
	chatsMessages,
	connections,
	users,
} from "@superset/db/schema";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { AutomationDbExecutor } from "../../../../automation/helpers";
import { toUser } from "../../../views";
import { isPersonalApp } from "../triggerAccounts";
import { appName } from "../triggerCatalogue";

type Message = typeof chatsMessages.$inferSelect;

/**
 * Pauses a group's Devs' triggers that listen on a person's own account, with a note for each: all of them when the
 * person leaves the group, or (`lent`) the ones pinned to an account they stop lending one Dev: `connectionId`, or any.
 */
export async function pauseTriggersOf(
	tx: AutomationDbExecutor,
	groupId: string,
	person: { id: string; name: string },
	lent?: { agentId: string; app: string; connectionId?: string },
): Promise<Message[]> {
	const rows = await tx
		.select({
			id: automations.id,
			name: automations.name,
			devName: chatsAgents.name,
			kind: automationTriggers.kind,
		})
		.from(automations)
		.innerJoin(chatsAgents, eq(chatsAgents.id, automations.devAgentId))
		.innerJoin(
			automationTriggers,
			eq(automationTriggers.automationId, automations.id),
		)
		.leftJoin(connections, eq(connections.id, automationTriggers.connectionId))
		.where(
			and(
				eq(automations.devGroupId, groupId),
				eq(automations.enabled, true),
				isNull(chatsAgents.ownerUserId),
				lent
					? and(
							eq(automations.devAgentId, lent.agentId),
							eq(sql`${automationTriggers.kind}::text`, lent.app),
							isNotNull(automationTriggers.connectionId),
							lent.connectionId
								? eq(automationTriggers.connectionId, lent.connectionId)
								: // A disconnect may delete the account's row before the member's turn-on ends.
									or(
										isNull(connections.id),
										eq(connections.connectedByUserId, person.id),
									),
						)
					: eq(
							sql`coalesce(${connections.connectedByUserId}, ${automations.ownerUserId})`,
							person.id,
						),
			),
		);
	const paused = new Map(
		rows.filter(({ kind }) => isPersonalApp(kind)).map((row) => [row.id, row]),
	);
	if (paused.size === 0) return [];
	await tx
		.update(automations)
		.set({ enabled: false })
		.where(inArray(automations.id, [...paused.keys()]));
	return tx
		.insert(chatsMessages)
		.values(
			[...paused.values()].map(({ name, devName, kind }) => ({
				groupId,
				text: `Paused ${devName}'s trigger “${name}”: it listened on ${person.name}'s ${appName(kind)} account. To keep it, ask ${devName} to add it again with your own account.`,
			})),
		)
		.returning();
}

/** Why a group Dev's trigger cannot run again: the person whose own account it listened on left its chat. */
export async function leftAccountOf(row: {
	id: string;
	ownerUserId: string;
	devAgentId: string;
	devGroupId: string;
}): Promise<string | null> {
	const [[dev], [stays], kinds] = await Promise.all([
		db
			.select({ ownerUserId: chatsAgents.ownerUserId })
			.from(chatsAgents)
			.where(eq(chatsAgents.id, row.devAgentId)),
		db
			.select({ userId: chatsGroupMembers.userId })
			.from(chatsGroupMembers)
			.where(
				and(
					eq(chatsGroupMembers.groupId, row.devGroupId),
					eq(chatsGroupMembers.userId, row.ownerUserId),
				),
			),
		db
			.select({ kind: automationTriggers.kind })
			.from(automationTriggers)
			.leftJoin(
				connections,
				eq(connections.id, automationTriggers.connectionId),
			)
			.where(
				and(
					eq(automationTriggers.automationId, row.id),
					or(
						isNull(connections.id),
						eq(connections.connectedByUserId, row.ownerUserId),
					),
				),
			),
	]);
	const personal = kinds.find(({ kind }) => isPersonalApp(kind));
	if (!dev || dev.ownerUserId !== null || stays || !personal) return null;
	const [person] = await db
		.select({ id: users.id, name: users.name, email: users.email })
		.from(users)
		.where(eq(users.id, row.ownerUserId));
	const name = person ? toUser(person).displayName : "Someone";
	return `It listened on ${name}'s ${appName(personal.kind)} account, and they left the chat. Add a new trigger instead: it listens on the account of the person who asks for it.`;
}
