import { db } from "@superset/db/client";
import {
	type ChatsTurnTrace,
	chatsSessions,
	type chatsTurns,
} from "@superset/db/schema";
import {
	httpSessionLog,
	readTurnTrace,
	type SessionLog,
} from "@superset/dev-runtime/sessionLog";
import { signAgentSessionTicket } from "@superset/shared/usercontent";
import { and, desc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { env } from "../../../env";

const TICKET_SECONDS = 60;

type Turn = Pick<
	typeof chatsTurns.$inferSelect,
	| "id"
	| "agentId"
	| "groupId"
	| "triggerId"
	| "runtime"
	| "trace"
	| "createdAt"
	| "startedAt"
	| "endedAt"
>;

export interface TurnTraceDeps {
	/** The sessions of the turn's Dev and chat that were open while it ran, newest first. */
	sessionsOf(turn: Turn): Promise<string[]>;
	logOf(sessionId: string): Pick<SessionLog, "read">;
}

export async function turnSessions(turn: Turn) {
	const began = turn.startedAt ?? turn.createdAt;
	const rows = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(
			and(
				turn.triggerId
					? eq(chatsSessions.triggerId, turn.triggerId)
					: and(
							eq(chatsSessions.agentId, turn.agentId),
							eq(chatsSessions.groupId, turn.groupId),
							isNull(chatsSessions.triggerId),
							isNull(chatsSessions.parentSessionId),
						),
				lte(chatsSessions.createdAt, turn.endedAt ?? new Date()),
				or(
					isNull(chatsSessions.archivedAt),
					gte(chatsSessions.archivedAt, began),
				),
			),
		)
		.orderBy(desc(chatsSessions.generation));
	return rows.map((row) => row.id);
}

const logOf = (sessionId: string) =>
	httpSessionLog({
		baseUrl: env.REALTIME_URL,
		sessionId,
		writeTicket: () =>
			signAgentSessionTicket(env.AGENT_SESSION_SECRET, {
				sessionId,
				scope: "write",
				exp: Math.floor(Date.now() / 1000) + TICKET_SECONDS,
			}),
	});

/**
 * A box turn's trace is the one its runner reported. A function turn's comes from its session log; a log that cannot be
 * read gives no trace, as a box turn that reported none.
 */
export async function turnTrace(
	turn: Turn,
	deps: TurnTraceDeps = { sessionsOf: turnSessions, logOf },
): Promise<ChatsTurnTrace | null> {
	if (turn.trace || turn.runtime !== "function") return turn.trace;
	try {
		for (const sessionId of await deps.sessionsOf(turn)) {
			const trace = await readTurnTrace(deps.logOf(sessionId), {
				id: turn.id,
				startedAtMs: turn.startedAt?.getTime() ?? null,
			});
			if (trace) return trace;
		}
	} catch (error) {
		console.error(`[chats] turn ${turn.id}: the trace was not read:`, error);
	}
	return null;
}
