import { db } from "@superset/db/client";
import {
	type ChatsTurnTrace,
	chatsSessions,
	type chatsTurns,
} from "@superset/db/schema";
import {
	httpSessionLog,
	type SessionLogClient,
	SessionLogGone,
	turnTraceOf,
} from "@superset/dev-runtime/sessionLog";
import { signAgentSessionTicket } from "@superset/shared/usercontent";
import { and, desc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { env } from "../../../../env";
import { inPlace } from "../../threads/place";

const TICKET_SECONDS = 60;

type Turn = Pick<
	typeof chatsTurns.$inferSelect,
	| "id"
	| "agentId"
	| "groupId"
	| "threadId"
	| "runtime"
	| "trace"
	| "createdAt"
	| "startedAt"
	| "endedAt"
>;

export interface TurnTraceDeps {
	/** The sessions of the turn's Dev and chat that were open while it ran, newest first. */
	sessionsOf(turn: Turn): Promise<string[]>;
	logOf(sessionId: string): Pick<SessionLogClient, "readTurn">;
}

interface SessionLink {
	id: string;
	previousSessionId: string | null;
}

/**
 * Session ids newest first, each followed by the session it names as its
 * previous one. Rows come newest created first; that order is used only
 * where the links do not say.
 */
export function newestFirst(rows: SessionLink[]): string[] {
	const named = new Set(rows.map((row) => row.previousSessionId));
	const byId = new Map(rows.map((row) => [row.id, row]));
	const ordered: string[] = [];
	for (const head of rows.filter((row) => !named.has(row.id))) {
		let row: SessionLink | undefined = head;
		while (row && !ordered.includes(row.id)) {
			ordered.push(row.id);
			row = row.previousSessionId ? byId.get(row.previousSessionId) : undefined;
		}
	}
	return ordered;
}

export async function turnSessions(turn: Turn) {
	const began = turn.startedAt ?? turn.createdAt;
	const rows = await db
		.select({
			id: chatsSessions.id,
			previousSessionId: chatsSessions.previousSessionId,
		})
		.from(chatsSessions)
		.where(
			and(
				eq(chatsSessions.agentId, turn.agentId),
				inPlace(chatsSessions, turn),
				eq(chatsSessions.kind, "chat"),
				lte(chatsSessions.createdAt, turn.endedAt ?? new Date()),
				or(
					isNull(chatsSessions.archivedAt),
					gte(chatsSessions.archivedAt, began),
				),
			),
		)
		.orderBy(desc(chatsSessions.createdAt));
	return newestFirst(rows);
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
 * A box turn's trace is the one its runner reported. A function turn's comes from the logs of the sessions it ran in,
 * oldest first, each time it is asked for. A log that has expired adds nothing; one that cannot be read gives no trace,
 * as a box turn that reported none.
 */
export async function turnTrace(
	turn: Turn,
	deps: TurnTraceDeps = { sessionsOf: turnSessions, logOf },
): Promise<ChatsTurnTrace | null> {
	if (turn.trace || turn.runtime !== "function") return turn.trace;
	try {
		const sessions = (await deps.sessionsOf(turn)).reverse();
		const logs = await Promise.all(
			sessions.map((sessionId) =>
				deps
					.logOf(sessionId)
					.readTurn(turn.id)
					.catch((error: unknown) => {
						if (error instanceof SessionLogGone) return [];
						throw error;
					}),
			),
		);
		return turnTraceOf(logs.flat(), {
			id: turn.id,
			startedAtMs: turn.startedAt?.getTime() ?? null,
		});
	} catch (error) {
		console.error(`[chats] turn ${turn.id}: the trace was not read:`, error);
		return null;
	}
}
