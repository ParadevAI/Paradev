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
import { alias } from "drizzle-orm/pg-core";
import { posthog } from "../../../../../lib/analytics";
import { organizationFlagEnabled } from "../../../../../lib/feature-flags";
import { DEBUG_VIEW_FLAG } from "../../../../../trpc";
import { isOrgAdmin } from "../../../../utils/active-org";

const ownerMembers = alias(members, "owner_members");

export type DebugAccess =
	| { kind: "not-member" }
	| { kind: "dev-not-in-chat" }
	| { kind: "not-owner"; organizationId: string }
	| { kind: "ok"; organizationId: string; sessionId: string | null };

/**
 * The Dev's owner may open it. A Dev no owner can use (a group's, or one whose owner left the organization) is open
 * to the organization's owners and admins. Someone who left the chat's organization is no longer a member of the chat.
 */
export async function findDebugAccess(query: {
	userId: string;
	groupId: string;
	devId: string;
	sessionId?: string;
}): Promise<DebugAccess> {
	const [row] = await db
		.select({
			organizationId: chatsGroups.organizationId,
			devId: chatsGroupAgents.agentId,
			ownerId: chatsAgents.ownerUserId,
			ownerMemberId: ownerMembers.id,
			role: members.role,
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
			ownerMembers,
			and(
				eq(ownerMembers.organizationId, chatsAgents.organizationId),
				eq(ownerMembers.userId, chatsAgents.ownerUserId),
			),
		)
		.leftJoin(
			chatsSessions,
			and(
				eq(chatsSessions.groupId, chatsGroupMembers.groupId),
				eq(chatsSessions.agentId, query.devId),
				query.sessionId
					? eq(chatsSessions.threadId, query.sessionId)
					: isNull(chatsSessions.threadId),
				isNull(chatsSessions.archivedAt),
				eq(chatsSessions.kind, "chat"),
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
	const ownerless = row.ownerMemberId === null;
	if (row.ownerId !== query.userId && !(ownerless && isOrgAdmin(row.role)))
		return { kind: "not-owner", organizationId: row.organizationId };
	return {
		kind: "ok",
		organizationId: row.organizationId,
		sessionId: row.sessionId,
	};
}

export const debugViewOn = (organizationId: string) =>
	organizationFlagEnabled(posthog, DEBUG_VIEW_FLAG, organizationId);
