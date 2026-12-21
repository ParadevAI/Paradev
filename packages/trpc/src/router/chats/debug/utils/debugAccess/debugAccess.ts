import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsGroupAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsSessions,
	members,
} from "@superset/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { posthog } from "../../../../../lib/analytics";
import { organizationFlagEnabled } from "../../../../../lib/feature-flags";
import { DEBUG_VIEW_FLAG } from "../../../../../trpc";

export type DebugAccess =
	| { kind: "not-member" }
	| { kind: "dev-not-in-chat" }
	| { kind: "not-owner"; organizationId: string }
	| { kind: "ok"; organizationId: string; sessionId: string | null };

/** Someone who left the chat's organization is no longer a member of the chat. */
export async function findDebugAccess(query: {
	userId: string;
	groupId: string;
	devId: string;
}): Promise<DebugAccess> {
	const [row] = await db
		.select({
			organizationId: chatsGroups.organizationId,
			devId: chatsGroupAgents.agentId,
			ownerId: chatsAgents.ownerUserId,
			sessionId: chatsSessions.id,
		})
		.from(chatsGroupMembers)
		.innerJoin(chatsGroups, eq(chatsGroups.id, chatsGroupMembers.groupId))
		.innerJoin(
			members,
			and(
				eq(members.organizationId, chatsGroups.organizationId),
				eq(members.userId, chatsGroupMembers.userId),
			),
		)
		.leftJoin(
			chatsGroupAgents,
			and(
				eq(chatsGroupAgents.groupId, chatsGroupMembers.groupId),
				eq(chatsGroupAgents.agentId, query.devId),
			),
		)
		.leftJoin(chatsAgents, eq(chatsAgents.id, chatsGroupAgents.agentId))
		.leftJoin(
			chatsSessions,
			and(
				eq(chatsSessions.groupId, chatsGroupMembers.groupId),
				eq(chatsSessions.agentId, query.devId),
				isNull(chatsSessions.archivedAt),
				isNull(chatsSessions.parentSessionId),
			),
		)
		.where(
			and(
				eq(chatsGroupMembers.groupId, query.groupId),
				eq(chatsGroupMembers.userId, query.userId),
			),
		);
	if (!row) return { kind: "not-member" };
	if (!row.devId) return { kind: "dev-not-in-chat" };
	if (row.ownerId !== query.userId)
		return { kind: "not-owner", organizationId: row.organizationId };
	return {
		kind: "ok",
		organizationId: row.organizationId,
		sessionId: row.sessionId,
	};
}

export const debugViewOn = (organizationId: string) =>
	organizationFlagEnabled(posthog, DEBUG_VIEW_FLAG, organizationId);
