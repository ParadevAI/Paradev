import { db } from "@superset/db/client";
import {
	chatsGroupAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsSessions,
	members,
} from "@superset/db/schema";
import { signAgentSessionTicket } from "@superset/shared/usercontent";
import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { env } from "../../../env";
import { chatsProcedure } from "../utils/chatsProcedure";

const TICKET_SECONDS = 15 * 60;

type SessionLogAccess =
	| { kind: "not-member" }
	| { kind: "dev-not-in-chat" }
	| { kind: "ok"; sessionId: string | null };

/** Someone who left the chat's organization is no longer a member of the chat. */
export async function findSessionLogAccess(query: {
	userId: string;
	groupId: string;
	devId: string;
}): Promise<SessionLogAccess> {
	const [row] = await db
		.select({
			devId: chatsGroupAgents.agentId,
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
		.leftJoin(
			chatsSessions,
			and(
				eq(chatsSessions.groupId, chatsGroupMembers.groupId),
				eq(chatsSessions.agentId, query.devId),
				isNull(chatsSessions.triggerId),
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
	return { kind: "ok", sessionId: row.sessionId };
}

export async function sessionLogTicket(
	claims: { sessionId: string; userId: string },
	config: { secret: string; realtimeUrl: string; now: number },
) {
	const ticket = await signAgentSessionTicket(config.secret, {
		sessionId: claims.sessionId,
		scope: "read",
		userId: claims.userId,
		exp: Math.floor(config.now / 1000) + TICKET_SECONDS,
	});
	return {
		sessionId: claims.sessionId,
		url: `${config.realtimeUrl}/v2/agent-runtime/sessions/${claims.sessionId}/stream`,
		baseUrl: `${config.realtimeUrl}/v2/agent-runtime`,
		ticket,
		expiresInSeconds: TICKET_SECONDS,
	};
}

/** A read ticket for the log of a Dev's open session in a chat the person is in; null when there is none. */
export const watchSessionLog = chatsProcedure
	.input(z.object({ groupId: z.string().uuid(), devId: z.string().uuid() }))
	.mutation(async ({ ctx, input }) => {
		const userId = ctx.session.user.id;
		const access = await findSessionLogAccess({ userId, ...input });
		if (access.kind === "not-member") {
			throw new TRPCError({ code: "NOT_FOUND", message: "Group not found" });
		}
		if (access.kind === "dev-not-in-chat") {
			throw new TRPCError({ code: "NOT_FOUND", message: "Dev not found" });
		}
		if (!access.sessionId) return null;
		return sessionLogTicket(
			{ sessionId: access.sessionId, userId },
			{
				secret: env.AGENT_SESSION_SECRET,
				realtimeUrl: env.REALTIME_URL,
				now: Date.now(),
			},
		);
	});
