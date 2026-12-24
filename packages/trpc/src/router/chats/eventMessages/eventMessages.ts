import { db } from "@superset/db/client";
import {
	type ChatsMessageEvent,
	chatsMessages,
	chatsTurns,
} from "@superset/db/schema";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { eventRef, eventsOfTurn } from "../threads/eventQueue";
import { threadForEvent } from "../threads/eventThread";
import { publishIn } from "../threads/place";
import { announceThread, titleFrom, touchThread } from "../threads/threads";
import { messageView } from "../views";

export const EVENT_NOTE_MAX = 200;

export type EventOutcome = "told" | "did" | "skipped";
type EventStatus = EventOutcome | "failed";

type TurnRow = typeof chatsTurns.$inferSelect;
type MessageRow = typeof chatsMessages.$inferSelect;

export const NOT_AN_EVENT_TURN =
	"report_event is only for a turn with a trigger's event";
const NOT_RUNNING = "This turn is no longer running";
const NOT_REPORTED = "The Dev reported no result.";
const NO_EVENT = "This turn's event message is gone";

export const cutNote = (text: string) => {
	const trimmed = text.trim();
	return trimmed.length > EVENT_NOTE_MAX
		? `${trimmed.slice(0, EVENT_NOTE_MAX - 1)}…`
		: trimmed;
};

async function publishCreated(message: MessageRow) {
	publishIn(message, {
		type: "message.created",
		message: await messageView(message),
		task: null,
	});
}

async function publishUpdated(message: MessageRow) {
	publishIn(message, {
		type: "message.updated",
		message: await messageView(message),
	});
}

/**
 * Posts an automation run's event in the Dev's chat, as the Dev, with the
 * title as its text; with `thread`, in the thread for what the event is
 * about. A run has one event message: posting it again does nothing and
 * returns null.
 */
export async function postEventMessage(input: {
	runId: string;
	agentId: string;
	groupId: string;
	event: ChatsMessageEvent;
	thread?: { key: string | null };
}): Promise<MessageRow | null> {
	const { runId, agentId, groupId, event, thread: about } = input;
	const said = {
		authorAgentId: agentId,
		text: event.title,
		automationRunId: runId,
		event,
	};
	const place = about
		? await threadForEvent(
				{
					groupId,
					agentId,
					automationId: event.automationId,
					runId,
					key: about.key,
					title: await titleFrom(event.title),
				},
				said,
			)
		: null;
	if (place?.message) {
		await announceThread(place.thread, place.message);
		return place.message;
	}
	const [message] = await db
		.insert(chatsMessages)
		.values({ ...said, groupId, threadId: place?.thread.id ?? null })
		.onConflictDoNothing({
			target: chatsMessages.automationRunId,
			where: sql`${chatsMessages.automationRunId} is not null`,
		})
		.returning();
	if (!message) return null;
	await Promise.all([touchThread(message), publishCreated(message)]);
	return message;
}

/** Sets what came of a run's event; `onlyOpen` leaves one the Dev already reported alone. Not an edit: `edited_at` stays. */
async function setEventStatus(
	runId: string,
	status: EventStatus,
	note: string | null,
	opts: { onlyOpen: boolean },
): Promise<MessageRow | null> {
	const [message] = await db
		.update(chatsMessages)
		.set({ eventStatus: status, eventNote: note ? cutNote(note) : null })
		.where(
			and(
				eq(chatsMessages.automationRunId, runId),
				opts.onlyOpen ? isNull(chatsMessages.eventStatus) : undefined,
			),
		)
		.returning();
	if (message) await publishUpdated(message);
	return message ?? null;
}

/** A run whose turn never started: its event could not be handled. */
export function failRunEvent(runId: string, reason: string) {
	return setEventStatus(runId, "failed", reason, { onlyOpen: true });
}

/** The event a report is on: the one it names, or the turn's only one. */
function reportedEvent(
	events: { runId: string | null; messageId: string }[],
	named: string | undefined,
): string {
	const prefix = named?.trim().replace(/^#/, "").toLowerCase();
	const matches = prefix
		? events.filter((event) => event.messageId.startsWith(prefix))
		: events;
	const [event] = matches;
	if (event?.runId && matches.length === 1) return event.runId;
	const ids = events.map((each) => eventRef(each.messageId)).join(", ");
	throw new Error(
		`Say which event you report on: set \`event\` to one of ${ids}`,
	);
}

/** The Dev's `report_event`: what it did with an event of its turn, its own or one it took, and a short note. The last call wins. */
export async function reportEvent(
	claims: { turnId: string; agentId: string },
	input: { status: EventOutcome; note: string; event?: string },
): Promise<void> {
	const [turn] = await db
		.select({
			agentId: chatsTurns.agentId,
			status: chatsTurns.status,
			superseded: chatsTurns.superseded,
			automationRunId: chatsTurns.automationRunId,
		})
		.from(chatsTurns)
		.where(eq(chatsTurns.id, claims.turnId));
	if (!turn || turn.agentId !== claims.agentId)
		throw new Error(NOT_AN_EVENT_TURN);
	const events = await eventsOfTurn(claims.turnId);
	if (events.length === 0)
		throw new Error(turn.automationRunId ? NO_EVENT : NOT_AN_EVENT_TURN);
	if (turn.status !== "running" || turn.superseded)
		throw new Error(NOT_RUNNING);
	const set = await setEventStatus(
		reportedEvent(events, input.event),
		input.status,
		input.note,
		{ onlyOpen: false },
	);
	if (!set) throw new Error(NO_EVENT);
}

/** A turn's error as the event's note: its first clause, as a sentence. */
export function failureNote(error: string | null, superseded: boolean) {
	if (superseded || !error) return "It was stopped before it finished.";
	const clause = error.split(": ")[0]?.trim() || error;
	const sentence = clause.charAt(0).toUpperCase() + clause.slice(1);
	return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

/**
 * At an automation turn's end, for an event the Dev did not report: failed
 * when the turn failed or was stopped; told when the Dev posted about it, with
 * its first such message as the note; otherwise skipped, in a thread with a
 * note that says so, else with the turn's final text. A message is about the
 * event when it replies to it, or when the event was the turn's only input.
 * True when the event shows that the turn failed.
 */
export async function settleTurnEvent(
	turn: Pick<
		TurnRow,
		"id" | "agentId" | "automationRunId" | "threadId" | "superseded" | "answer"
	>,
	ended: { error: string | null },
): Promise<boolean> {
	if (!turn.automationRunId) return false;
	if (ended.error || turn.superseded) {
		await setEventStatus(
			turn.automationRunId,
			"failed",
			failureNote(ended.error, turn.superseded),
			{ onlyOpen: true },
		);
		const [event] = await db
			.select({ status: chatsMessages.eventStatus })
			.from(chatsMessages)
			.where(eq(chatsMessages.automationRunId, turn.automationRunId));
		return event?.status === "failed";
	}
	const events = await eventsOfTurn(turn.id);
	const event = events.find((each) => each.runId === turn.automationRunId);
	if (!event) return false;
	const isOnlyInput = events.every((each) => each.turnId === turn.id);
	const [posted] = await db
		.select({ text: chatsMessages.text })
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.turnId, turn.id),
				eq(chatsMessages.authorAgentId, turn.agentId),
				isOnlyInput ? undefined : eq(chatsMessages.replyToId, event.messageId),
			),
		)
		.orderBy(asc(chatsMessages.createdAt))
		.limit(1);
	await (posted
		? setEventStatus(turn.automationRunId, "told", posted.text, {
				onlyOpen: true,
			})
		: setEventStatus(
				turn.automationRunId,
				"skipped",
				turn.threadId === null ? turn.answer : NOT_REPORTED,
				{ onlyOpen: true },
			));
	return false;
}
