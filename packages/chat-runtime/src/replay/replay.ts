import type {
	Cursor,
	DurableEnvelope,
	RESET_REASONS,
} from "@superset/chat/protocol";
import { envelopeSchema, isDurableEnvelope } from "@superset/chat/protocol";
import { and, asc, desc, eq, gt, lt, max } from "drizzle-orm";
import type { ChatDb, JournalRow } from "../db";
import { chatJournal } from "../db";
import { limitItemOutput, TOOL_OUTPUT_LIMIT } from "../harness/limitToolOutput";
import { readSessionRow } from "../projection";

export type ChatResetReason = (typeof RESET_REASONS)[number];

export type ReplayResult =
	| { ok: true; envelopes: DurableEnvelope[] }
	| { ok: false; reset: ChatResetReason };

export type FoldResult<T> =
	| { ok: true; value: T }
	| { ok: false; reset: ChatResetReason };

export type PageResult =
	| { ok: true; envelopes: DurableEnvelope[]; nextBefore: Cursor | null }
	| { ok: false; reset: ChatResetReason };

/** A new row stays under this, so only one stored before the limit is cut. */
const UNLIMITED_ROW_CHARS = 5 * TOOL_OUTPUT_LIMIT;

export function parseJournalRow(row: JournalRow): DurableEnvelope {
	const envelope = envelopeSchema.parse({
		v: 1,
		sessionId: row.sessionId,
		cursor: { epoch: row.epoch, seq: row.seq },
		ts: row.ts,
		event: JSON.parse(row.eventJson),
	});
	if (!isDurableEnvelope(envelope)) {
		throw new Error(
			`chat journal row ${row.sessionId}:${row.seq} is not durable`,
		);
	}
	const { event } = envelope;
	if (event.type !== "item" || row.eventJson.length <= UNLIMITED_ROW_CHARS) {
		return envelope;
	}
	return {
		...envelope,
		event: { ...event, item: limitItemOutput(event.item) },
	};
}

function parseJournalRows(rows: JournalRow[]): DurableEnvelope[] | null {
	const envelopes: DurableEnvelope[] = [];
	for (const row of rows) {
		try {
			envelopes.push(parseJournalRow(row));
		} catch {
			return null;
		}
	}
	return envelopes;
}

export function latestSeq(
	db: ChatDb,
	sessionId: string,
	epoch: string,
): number {
	const row = db
		.select({ value: max(chatJournal.seq) })
		.from(chatJournal)
		.where(
			and(eq(chatJournal.sessionId, sessionId), eq(chatJournal.epoch, epoch)),
		)
		.get();
	return row?.value ?? 0;
}

/** A row can hold megabytes, so a long chat is never read in one query. */
const READ_BATCH_ROWS = 10;

class UnreadableJournalError extends Error {}

export function* journalRowsSince(
	db: ChatDb,
	sessionId: string,
	cursor: Cursor,
): Generator<JournalRow> {
	let after = cursor.seq;
	for (;;) {
		const rows = db
			.select()
			.from(chatJournal)
			.where(
				and(
					eq(chatJournal.sessionId, sessionId),
					eq(chatJournal.epoch, cursor.epoch),
					gt(chatJournal.seq, after),
				),
			)
			.orderBy(asc(chatJournal.seq))
			.limit(READ_BATCH_ROWS)
			.all();
		for (const row of rows) {
			yield row;
			after = row.seq;
		}
		if (rows.length < READ_BATCH_ROWS) return;
	}
}

function* envelopesSince(
	db: ChatDb,
	sessionId: string,
	cursor: Cursor,
): Generator<DurableEnvelope> {
	for (const row of journalRowsSince(db, sessionId, cursor)) {
		let envelope: DurableEnvelope;
		try {
			envelope = parseJournalRow(row);
		} catch {
			throw new UnreadableJournalError();
		}
		yield envelope;
	}
}

/** Hands the events to `fold` one at a time, so only what it keeps stays in memory. */
export function foldSince<T>(
	db: ChatDb,
	sessionId: string,
	cursor: Cursor,
	fold: (envelopes: Iterable<DurableEnvelope>) => T,
): FoldResult<T> {
	const session = readSessionRow(db, sessionId);
	if (!session) return { ok: false, reset: "session_not_found" };
	if (session.epoch !== cursor.epoch) {
		return { ok: false, reset: "epoch_changed" };
	}

	const last = latestSeq(db, sessionId, session.epoch);
	if (last === 0 && cursor.seq > 0) {
		return { ok: false, reset: "journal_missing" };
	}
	if (cursor.seq > last) return { ok: false, reset: "invalid_cursor" };

	try {
		return { ok: true, value: fold(envelopesSince(db, sessionId, cursor)) };
	} catch (error) {
		if (!(error instanceof UnreadableJournalError)) throw error;
		return { ok: false, reset: "journal_missing" };
	}
}

export function readSince(
	db: ChatDb,
	sessionId: string,
	cursor: Cursor,
): ReplayResult {
	const read = foldSince(db, sessionId, cursor, (envelopes) => [...envelopes]);
	return read.ok ? { ok: true, envelopes: read.value } : read;
}

export function readPage(
	db: ChatDb,
	sessionId: string,
	options: { before?: Cursor; limit: number },
): PageResult {
	const session = readSessionRow(db, sessionId);
	if (!session) return { ok: false, reset: "session_not_found" };
	if (options.before && session.epoch !== options.before.epoch) {
		return { ok: false, reset: "epoch_changed" };
	}
	if (
		options.before &&
		options.before.seq > latestSeq(db, sessionId, session.epoch)
	) {
		return { ok: false, reset: "invalid_cursor" };
	}
	if (options.limit <= 0) return { ok: true, envelopes: [], nextBefore: null };

	const filters = [
		eq(chatJournal.sessionId, sessionId),
		eq(chatJournal.epoch, session.epoch),
	];
	if (options.before) filters.push(lt(chatJournal.seq, options.before.seq));

	const rows = db
		.select()
		.from(chatJournal)
		.where(and(...filters))
		.orderBy(desc(chatJournal.seq))
		.limit(options.limit + 1)
		.all();

	const page = rows.slice(0, options.limit).reverse();
	const oldest = page[0];
	const nextBefore =
		rows.length > options.limit && oldest
			? { epoch: session.epoch, seq: oldest.seq }
			: null;

	const envelopes = parseJournalRows(page);
	if (!envelopes) return { ok: false, reset: "journal_missing" };

	return { ok: true, envelopes, nextBefore };
}
