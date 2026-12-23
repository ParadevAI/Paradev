import { db } from "@superset/db/client";
import { chatsTurns } from "@superset/db/schema";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { env } from "../../../env";
import { watchTicket } from "../turns";
import { chatsTurnRuntime } from "../turns/runtime";
import { chatsDebugProcedure } from "../utils/chatsProcedure";
import { sessionLogTicket } from "./sessionLog";
import { turnTrace } from "./turnTrace";
import { findDebugAccess } from "./utils/debugAccess";

/** Without `sessionId`, the Dev's memory of the chat's main conversation. */
const devInput = z.object({
	groupId: z.string().uuid(),
	devId: z.string().uuid(),
	sessionId: z.string().uuid().optional(),
});

/** The person is in the chat, in the organization they act in, and may debug the Dev (see `findDebugAccess`). */
async function assertDebugAccess(
	query: Parameters<typeof findDebugAccess>[0],
	activeOrganizationId: string,
) {
	const access = await findDebugAccess(query);
	if (
		access.kind === "not-member" ||
		(access.kind !== "dev-not-in-chat" &&
			access.organizationId !== activeOrganizationId)
	) {
		throw new TRPCError({ code: "NOT_FOUND", message: "Group not found" });
	}
	if (access.kind === "dev-not-in-chat") {
		throw new TRPCError({ code: "NOT_FOUND", message: "Dev not found" });
	}
	if (access.kind === "not-owner") {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Only the Dev's owner sees its debug view.",
		});
	}
	return access;
}

/**
 * Everything a Dev's model saw and did, for its owner (or an admin, for a Dev with no owner) while we test. No compatibility promise, and no product screen
 * depends on it: see packages/trpc/AGENTS.md.
 */
export const chatsDebugRouter = {
	enabled: chatsDebugProcedure.query(() => true),

	/** A debug ticket for the log of the Dev's open session in the chat; null when there is none. */
	sessionLog: chatsDebugProcedure
		.input(devInput)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const access = await assertDebugAccess(
				{ userId, ...input },
				ctx.activeOrganizationId,
			);
			if (!access.sessionId) return null;
			return sessionLogTicket(
				{ sessionId: access.sessionId, userId },
				{
					secret: env.AGENT_SESSION_SECRET,
					realtimeUrl: env.REALTIME_URL,
					now: Date.now(),
				},
			);
		}),

	/** Where the Dev's box streams its work in the chat, for a box turn, with a short-lived read-only token. */
	watchToken: chatsDebugProcedure
		.input(devInput)
		.mutation(async ({ ctx, input }) => {
			await assertDebugAccess(
				{ userId: ctx.session.user.id, ...input },
				ctx.activeOrganizationId,
			);
			const runtime = chatsTurnRuntime();
			const ticket = runtime
				? await watchTicket(runtime, input.devId, input.groupId)
				: null;
			if (!ticket) {
				throw new TRPCError({
					code: "CONFLICT",
					message: "That Dev isn't working right now",
				});
			}
			return ticket;
		}),

	/** What the Dev did in one turn: its thinking and every tool call. */
	turnTrace: chatsDebugProcedure
		.input(z.object({ turnId: z.string().uuid() }))
		.query(async ({ ctx, input }) => {
			const [turn] = await db
				.select()
				.from(chatsTurns)
				.where(eq(chatsTurns.id, input.turnId));
			if (!turn) {
				throw new TRPCError({ code: "NOT_FOUND", message: "Turn not found" });
			}
			await assertDebugAccess(
				{
					userId: ctx.session.user.id,
					groupId: turn.groupId,
					devId: turn.agentId,
				},
				ctx.activeOrganizationId,
			);
			return turnTrace(turn);
		}),
} satisfies TRPCRouterRecord;
