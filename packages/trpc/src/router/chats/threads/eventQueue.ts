import { db, dbWs } from "@superset/db/client";
import {
	chatsAgents,
	chatsMessages,
	chatsThreads,
	chatsTurns,
} from "@superset/db/schema";
import type { Steering } from "@superset/dev-runtime/runTurnStep";
import { inputsOf, type TranscriptRow } from "@superset/dev-runtime/sessionLog";
import {
	and,
	asc,
	eq,
	inArray,
	isNull,
	ne,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { publishAutomationsChanged } from "../devAutomations/utils/publishAutomationsChanged";
import type { TurnDeps } from "../turns/engine";
import { inPlace, type Place, publishIn } from "./place";

/**
 * A thread's events wait as queued turns. The turn that runs there takes them: `joinedTurnId` names it from then on.
 * A taken event stays `queued` until the session's log has its text, so a step that crashed in between gives it again,
 * and is `running` after. It ends with the turn that took it, or goes back to the queue.
 */

type Tx = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];
type TurnRow = typeof chatsTurns.$inferSelect;
type Taker = Pick<TurnRow, "id" | "agentId"> & Place;

/** How many waiting events a turn takes together. */
export const EVENTS_AT_ONCE = 10;

export const lockDev = (tx: Tx, agentId: string) =>
	tx
		.select({ id: chatsAgents.id })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, agentId))
		.for("update");

const isWaiting = (turn: Omit<Taker, "id">): SQL =>
	and(
		eq(chatsTurns.agentId, turn.agentId),
		inPlace(chatsTurns, turn),
		eq(chatsTurns.startedBy, "automation"),
		eq(chatsTurns.status, "queued"),
		eq(chatsTurns.superseded, false),
		isNull(chatsTurns.joinedTurnId),
	) as SQL;

/** By when the event came: one that was put back in the queue keeps its place. */
const byArrival = [
	asc(sql`coalesce(${chatsMessages.createdAt}, ${chatsTurns.createdAt})`),
	asc(chatsTurns.id),
];

const eventColumns = {
	id: chatsTurns.id,
	joinedTurnId: chatsTurns.joinedTurnId,
	prompt: chatsTurns.prompt,
	createdAt: chatsTurns.createdAt,
};

const eventsWhere = (
	tx: Pick<PgDatabase<PgQueryResultHKT>, "select">,
	where: SQL,
) =>
	tx
		.select(eventColumns)
		.from(chatsTurns)
		.leftJoin(
			chatsMessages,
			eq(chatsMessages.automationRunId, chatsTurns.automationRunId),
		)
		.where(where)
		.orderBy(...byArrival);

/** The Dev's event that waits longest in the thread. */
export async function firstWaitingEvent(
	tx: Pick<typeof dbWs, "select">,
	turn: Omit<Taker, "id">,
) {
	const [first] = await eventsWhere(tx, isWaiting(turn)).limit(1);
	return first ?? null;
}

/** Under the Dev's row lock, as claims are, so an event is claimed by its own run or taken, never both. */
async function takeEvents(turn: Taker, limit: number) {
	return dbWs.transaction(async (tx) => {
		await lockDev(tx, turn.agentId);
		const [taker] = await tx
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.id, turn.id),
					eq(chatsTurns.status, "running"),
					eq(chatsTurns.superseded, false),
					isNull(chatsTurns.settledAt),
				),
			);
		if (!taker) return [];
		const events = await eventsWhere(tx, isWaiting(turn)).limit(limit);
		if (events.length > 0)
			await tx
				.update(chatsTurns)
				.set({ joinedTurnId: turn.id })
				.where(
					inArray(
						chatsTurns.id,
						events.map((event) => event.id),
					),
				);
		return events;
	});
}

const LEAD =
	"Events came in for this thread. Handle each one as its trigger's instructions say. Call `report_event` once for each event of this turn, with `event` set to its `Event message` id.";

/** The events of a trigger's thread as what reaches a turn while it runs there: read before each model request. */
export function eventSteering(
	deps: Pick<TurnDeps, "turnRuns" | "now">,
	turn: Taker & Pick<TurnRow, "automationRunId">,
	/** `rows`: the session's log as the step found it. `starts`: the turn's own input is not in it yet. */
	{ rows, starts }: { rows: TranscriptRow[]; starts: boolean },
): Steering {
	const given = new Set<string>();
	let room =
		starts && turn.automationRunId ? EVENTS_AT_ONCE - 1 : EVENTS_AT_ONCE;
	let before: string[] | null = inputsOf(rows, turn.id);
	const read = async (ids: string[]) => {
		if (ids.length === 0) return;
		await db
			.update(chatsTurns)
			.set({ status: "running", startedAt: deps.now?.() ?? new Date() })
			.where(
				and(
					inArray(chatsTurns.id, ids),
					eq(chatsTurns.joinedTurnId, turn.id),
					eq(chatsTurns.status, "queued"),
				),
			);
		publishAutomationsChanged(turn.groupId);
	};
	return {
		async unread() {
			const found = await eventsWhere(
				db,
				or(
					isWaiting(turn),
					and(
						eq(chatsTurns.joinedTurnId, turn.id),
						eq(chatsTurns.status, "queued"),
					),
				) as SQL,
			);
			const isLogged = (event: { prompt: string | null }) =>
				before?.some((text) => text.includes(event.prompt ?? "")) ?? false;
			const taken = found.filter((event) => event.joinedTurnId !== null);
			await read(taken.filter(isLogged).map((event) => event.id));
			const left = taken.filter(
				(event) => !isLogged(event) && !given.has(event.id),
			);
			before = null;
			const most = room - left.length;
			room = EVENTS_AT_ONCE;
			const next =
				most > 0 && found.length > taken.length
					? await takeEvents(turn, most)
					: [];
			// Their own runs find them taken, and stop.
			await Promise.all(next.map((event) => deps.turnRuns.free(event.id)));
			return [...left, ...next].map((event, index) => {
				given.add(event.id);
				// For the apps it no longer waits: the turn that took it shows the work.
				publishIn(turn, {
					type: "turn.ended",
					devId: turn.agentId,
					groupId: turn.groupId,
					turnId: event.id,
				});
				const text = event.prompt ?? "";
				return {
					id: event.id,
					text: index === 0 ? `${LEAD}\n\n${text}` : text,
				};
			});
		},
		read,
	};
}

/** Whether the thread is a trigger's, where events come in. */
export async function isTriggerThread(
	threadId: string | null,
): Promise<boolean> {
	if (threadId === null) return false;
	const [thread] = await db
		.select({ runId: chatsThreads.automationRunId })
		.from(chatsThreads)
		.where(eq(chatsThreads.id, threadId));
	return Boolean(thread?.runId);
}

/** Whether the turn took events: their text is not a person's. */
export async function tookEvents(turnId: string): Promise<boolean> {
	const [event] = await db
		.select({ id: chatsTurns.id })
		.from(chatsTurns)
		.where(eq(chatsTurns.joinedTurnId, turnId))
		.limit(1);
	return event !== undefined;
}

/**
 * The turn ended, in this transaction: so do the events it took. Back in the queue go those the Dev never read, and
 * those it had not reported when a newer message replaced the turn. Returns the ids that went back; each needs a run.
 */
export async function endTakenEvents(
	tx: Tx,
	turn: Pick<TurnRow, "id" | "superseded" | "error">,
	now: Date,
): Promise<string[]> {
	const taken = await tx
		.select({
			id: chatsTurns.id,
			status: chatsTurns.status,
			superseded: chatsTurns.superseded,
			reported: chatsMessages.eventStatus,
		})
		.from(chatsTurns)
		.leftJoin(
			chatsMessages,
			eq(chatsMessages.automationRunId, chatsTurns.automationRunId),
		)
		.where(
			and(eq(chatsTurns.joinedTurnId, turn.id), ne(chatsTurns.status, "ended")),
		);
	const isUndone = (event: (typeof taken)[number]) =>
		!event.superseded &&
		(event.status === "queued" || (turn.superseded && event.reported === null));
	const back = taken.filter(isUndone).map((event) => event.id);
	const done = taken
		.filter((event) => !isUndone(event))
		.map((event) => event.id);
	if (back.length > 0)
		await tx
			.update(chatsTurns)
			.set({
				status: "queued",
				joinedTurnId: null,
				startedAt: null,
				// How long a turn may wait counts from here.
				createdAt: now,
			})
			.where(inArray(chatsTurns.id, back));
	if (done.length > 0)
		await tx
			.update(chatsTurns)
			.set({ status: "ended", endedAt: now, error: turn.error })
			.where(inArray(chatsTurns.id, done));
	return back;
}

/** The events that ended with the turn that took them. */
export const eventsEndedWith = (turnId: string): Promise<TurnRow[]> =>
	db
		.select()
		.from(chatsTurns)
		.where(
			and(eq(chatsTurns.joinedTurnId, turnId), eq(chatsTurns.status, "ended")),
		);
