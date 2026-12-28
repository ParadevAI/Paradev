import { dbWs } from "@superset/db/client";
import {
	accountBanEvents,
	agentCredentials,
	apikeys,
	connections,
	deviceCodes,
	githubUserConnections,
	oauthAccessTokens,
	oauthRefreshTokens,
	sessions,
	staffMembers,
	users,
} from "@superset/db/schema";
import { isStaffEmail } from "@superset/shared/constants";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { queueRulesReapply } from "../../lib/sandbox/reapply-rules";
import { adminProcedure } from "../../trpc";

const target = z.object({ userId: z.uuid() });
const change = target
	.extend({
		email: z.string().min(1),
		version: z.int().nonnegative(),
		banned: z.boolean(),
		reason: z.string().trim().min(1).max(1000),
	})
	.strict();

type Transaction = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];

async function readStatus(
	tx: Transaction,
	actorId: string,
	userId: string,
	lock: boolean,
) {
	const query = tx
		.select({ id: users.id, email: users.email })
		.from(users)
		.where(and(eq(users.id, userId), isNull(users.deletedAt)));
	const [user] = await (lock ? query.for("update") : query);
	if (!user) throw new TRPCError({ code: "NOT_FOUND" });
	const [event] = await tx
		.select({ id: accountBanEvents.id, banned: accountBanEvents.banned })
		.from(accountBanEvents)
		.where(eq(accountBanEvents.userId, user.id))
		.orderBy(desc(accountBanEvents.id))
		.limit(1);
	return {
		userId: user.id,
		email: user.email,
		protected:
			user.id === actorId || isStaffEmail(user.email.trim().toLowerCase()),
		banned: event?.banned ?? false,
		version: event?.id ?? 0,
	};
}

async function requireStaffSession(
	tx: Transaction,
	actorId: string,
	token: string,
) {
	const [actor] = await tx
		.select({ email: users.email, emailVerified: users.emailVerified })
		.from(users)
		.innerJoin(sessions, eq(users.id, sessions.userId))
		.innerJoin(staffMembers, eq(users.id, staffMembers.userId))
		.where(
			and(
				eq(users.id, actorId),
				isNull(users.deletedAt),
				eq(sessions.token, token),
				gt(sessions.expiresAt, new Date()),
			),
		);
	if (!actor?.emailVerified || !isStaffEmail(actor.email))
		throw new TRPCError({ code: "FORBIDDEN" });
}

async function revokeAccess(tx: Transaction, userId: string) {
	await tx
		.delete(oauthAccessTokens)
		.where(eq(oauthAccessTokens.userId, userId));
	await tx
		.delete(oauthRefreshTokens)
		.where(eq(oauthRefreshTokens.userId, userId));
	await tx.delete(sessions).where(eq(sessions.userId, userId));
	await tx.delete(apikeys).where(eq(apikeys.referenceId, userId));
	await tx.delete(deviceCodes).where(eq(deviceCodes.userId, userId));
	await tx.delete(agentCredentials).where(eq(agentCredentials.userId, userId));
	await tx
		.delete(githubUserConnections)
		.where(eq(githubUserConnections.userId, userId));
	await tx
		.delete(connections)
		.where(
			and(
				eq(connections.ownerKind, "user"),
				eq(connections.connectedByUserId, userId),
			),
		);
}

export const accountBanProcedures = {
	accountBanStatus: adminProcedure.input(target).query(({ ctx, input }) =>
		dbWs.transaction(async (tx) => {
			await requireStaffSession(
				tx,
				ctx.session.user.id,
				ctx.session.session.token,
			);
			return readStatus(tx, ctx.session.user.id, input.userId, false);
		}),
	),
	setAccountBan: adminProcedure
		.input(change)
		.mutation(async ({ ctx, input }) => {
			const actorId = ctx.session.user.id;
			try {
				const result = await dbWs.transaction(async (tx) => {
					await requireStaffSession(tx, actorId, ctx.session.session.token);
					const status = await readStatus(tx, actorId, input.userId, true);
					if (status.protected) throw new TRPCError({ code: "FORBIDDEN" });
					if (
						status.version !== input.version ||
						status.email !== input.email ||
						status.banned === input.banned
					)
						throw new TRPCError({ code: "CONFLICT" });
					await revokeAccess(tx, status.userId);
					const [event] = await tx
						.insert(accountBanEvents)
						.values({
							userId: status.userId,
							actorId,
							banned: input.banned,
							reason: input.reason,
							createdAt: sql`clock_timestamp()`,
						})
						.returning({ id: accountBanEvents.id });
					if (!event) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
					return { ...status, banned: input.banned, version: event.id };
				});
				if (result.banned) await queueRulesReapply({ userId: result.userId });
				return result;
			} catch (error) {
				if (error instanceof TRPCError) throw error;
				// Drizzle errors can include the bound audit reason.
				throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
			}
		}),
};
