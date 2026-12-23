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
import { messageIdField } from "../turns/turn-header";
import { inPlace, type Place, publishIn } from "./place";

/**
 * A thread's events wait as queued turns. The turn that runs there takes them: `joinedTurnId` names it from then on.
 * A task's turn takes the messages that wait for its Dev in the task's thread in the same way.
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

type Waiting = Extract<TurnRow["startedBy"], "automation" | "message">;

const isWaiting = (turn: Omit<Taker, "id">, startedBy: Waiting): SQL =>
	and(
		eq(chatsTurns.agentId, turn.agentId),
		inPlace(chatsTurns, turn),
		eq(chatsTurns.startedBy, startedBy),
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
	messageId: chatsTurns.messageId,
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
	const [first] = await eventsWhere(tx, isWaiting(turn, "automation")).limit(1);
	return first ?? null;
}

/** Under the Dev's row lock, as claims are, so an event is claimed by its own run or taken, never both. */
async function takeWaiting(turn: Taker, startedBy: Waiting, limit: number) {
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
		const events = await eventsWhere(tx, isWaiting(turn, startedBy)).limit(
			limit,
		);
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

const MESSAGE_LEAD =
	"People wrote in this thread while you work on its task. Answer each message once, here, with `send_update`, and do what it asks of the task. Then go on with the task: your final message is still its whole result, also if you wrote it already.";

type WaitingRow = {
	[K in "id" | "joinedTurnId" | "prompt" | "messageId"]: TurnRow[K];
};

interface Queue {
	startedBy: Waiting;
	lead: string;
	/** Null when there is nothing left to read. */
	textOf: (row: WaitingRow) => Promise<string | null>;
	isIn: (logged: string, row: WaitingRow) => boolean;
	onRead?: () => void;
}

/** `rows`: the session's log as the step found it. `starts`: the turn's own input is not in it yet. */
interface StepLog {
	rows: TranscriptRow[];
	starts: boolean;
}

type SteeringDeps = Pick<TurnDeps, "turnRuns" | "now">;

/** The events of a trigger's thread as what reaches a turn while it runs there: read before each model request. */
export const eventSteering = (
	deps: SteeringDeps,
	turn: Taker & Pick<TurnRow, "automationRunId">,
	log: StepLog,
): Steering =>
	steeringFrom(deps, turn, log, {
		startedBy: "automation",
		lead: LEAD,
		textOf: async (event) => event.prompt ?? "",
		isIn: (logged, event) => logged.includes(event.prompt ?? ""),
		onRead: () => publishAutomationsChanged(turn.groupId),
	});

/** What people write to the Dev in its task's thread, as what reaches the task's turn while it runs there. */
export const messageSteering = (
	deps: SteeringDeps,
	turn: Taker & Pick<TurnRow, "automationRunId">,
	log: StepLog,
	textOf: (messageId: string) => Promise<string | null>,
): Steering =>
	steeringFrom(deps, turn, log, {
		startedBy: "message",
		lead: MESSAGE_LEAD,
		textOf: async ({ messageId }) => (messageId ? textOf(messageId) : null),
		isIn: (logged, { messageId }) =>
			messageId !== null &&
			logged.includes(messageIdField(messageId).join(": ")),
	});

function steeringFrom(
	deps: SteeringDeps,
	turn: Taker & Pick<TurnRow, "automationRunId">,
	{ rows, starts }: StepLog,
	queue: Queue,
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
		queue.onRead?.();
	};
	return {
		async unread() {
			const found = await eventsWhere(
				db,
				or(
					isWaiting(turn, queue.startedBy),
					and(
						eq(chatsTurns.joinedTurnId, turn.id),
						eq(chatsTurns.status, "queued"),
						eq(chatsTurns.superseded, false),
					),
				) as SQL,
			);
			const isLogged = (row: WaitingRow) =>
				before?.some((text) => queue.isIn(text, row)) ?? false;
			const taken = found.filter((row) => row.joinedTurnId !== null);
			await read(taken.filter(isLogged).map((row) => row.id));
			const left = taken.filter((row) => !isLogged(row) && !given.has(row.id));
			before = null;
			const most = room - left.length;
			room = EVENTS_AT_ONCE;
			const next =
				most > 0 && found.length > taken.length
					? await takeWaiting(turn, queue.startedBy, most)
					: [];
			// Their own runs find them taken, and stop.
			await Promise.all(next.map((row) => deps.turnRuns.free(row.id)));
			const texts = await Promise.all(
				[...left, ...next].map(async (row) => {
					given.add(row.id);
					// For the apps it no longer waits: the turn that took it shows the work.
					publishIn(turn, {
						type: "turn.ended",
						devId: turn.agentId,
						groupId: turn.groupId,
						turnId: row.id,
					});
					return { id: row.id, text: await queue.textOf(row) };
				}),
			);
			return texts
				.filter((row): row is { id: string; text: string } => row.text !== null)
				.map(({ id, text }, index) => ({
					id,
					text: index === 0 ? `${queue.lead}\n\n${text}` : text,
				}));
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
			startedBy: chatsTurns.startedBy,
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
		(event.status === "queued" ||
			(event.startedBy === "automation" &&
				turn.superseded &&
				event.reported === null));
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
