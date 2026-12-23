import { db, dbWs } from "@superset/db/client";
import {
	type ChatsMessageEvent,
	chatsMessages,
	chatsTurns,
} from "@superset/db/schema";
import { chatsGroupChannel } from "@superset/shared/chats-realtime";
import { and, asc, eq, gte, isNull, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { publishChats } from "../publish";
import { threadForEvent } from "../threads/eventThread";
import { publishIn } from "../threads/place";
import { newThreadView, titleFrom } from "../threads/threads";
import { messageView } from "../views";

export const EVENT_NOTE_MAX = 200;

export type EventOutcome = "told" | "did" | "skipped";
type EventStatus = EventOutcome | "failed";

type TurnRow = typeof chatsTurns.$inferSelect;
type MessageRow = typeof chatsMessages.$inferSelect;

export const NOT_AN_EVENT_TURN =
	"report_event is only for a turn with a trigger's event";
const NOT_RUNNING = "This turn is no longer running";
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
	const post = async (
		tx: Pick<PgDatabase<PgQueryResultHKT>, "insert">,
		threadId: string | null,
	) => {
		const [message] = await tx
			.insert(chatsMessages)
			.values({
				groupId,
				threadId,
				authorAgentId: agentId,
				text: event.title,
				automationRunId: runId,
				event,
			})
			.onConflictDoNothing({
				target: chatsMessages.automationRunId,
				where: sql`${chatsMessages.automationRunId} is not null`,
			})
			.returning();
		return message ?? null;
	};
	if (!about) {
		const message = await post(db, null);
		if (message) await publishCreated(message);
		return message;
	}
	const title = await titleFrom(event.title);
	const { thread, isNew, message } = await dbWs.transaction(async (tx) => {
		const opened = await threadForEvent(tx, {
			groupId,
			agentId,
			automationId: event.automationId,
			runId,
			key: about.key,
			title,
		});
		return { ...opened, message: await post(tx, opened.thread.id) };
	});
	if (isNew)
		publishChats(chatsGroupChannel(groupId), {
			type: "thread.created",
			thread: newThreadView(thread),
		});
	if (message) await publishCreated(message);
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
	const ids = events.map((each) => `#${each.messageId.slice(0, 8)}`).join(", ");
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
	const events = await db
		.select({
			runId: chatsMessages.automationRunId,
			messageId: chatsMessages.id,
		})
		.from(chatsTurns)
		.innerJoin(
			chatsMessages,
			eq(chatsMessages.automationRunId, chatsTurns.automationRunId),
		)
		.where(
			or(
				eq(chatsTurns.id, claims.turnId),
				eq(chatsTurns.joinedTurnId, claims.turnId),
			),
		)
		.orderBy(asc(chatsMessages.createdAt));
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
 * when the turn failed or was stopped; told when the Dev posted in the turn,
 * with its first message as the note; otherwise skipped, with its final text.
 * True when the event shows that the turn failed. `since`: when the turn got
 * the event, for one it took while it ran; what it posted before is not about it.
 */
export async function settleTurnEvent(
	turn: Pick<
		TurnRow,
		"id" | "agentId" | "automationRunId" | "superseded" | "answer"
	>,
	ended: { error: string | null },
	since: Date | null = null,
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
	const [posted] = await db
		.select({ text: chatsMessages.text })
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.turnId, turn.id),
				eq(chatsMessages.authorAgentId, turn.agentId),
				since ? gte(chatsMessages.createdAt, since) : undefined,
			),
		)
		.orderBy(asc(chatsMessages.createdAt))
		.limit(1);
	await (posted
		? setEventStatus(turn.automationRunId, "told", posted.text, {
				onlyOpen: true,
			})
		: setEventStatus(turn.automationRunId, "skipped", turn.answer ?? null, {
				onlyOpen: true,
			}));
	return false;
}
