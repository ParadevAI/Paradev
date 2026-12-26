import {
	AcpEventMapper,
	type MappedOutput,
} from "@superset/agent-harness/events";
import type {
	Cursor,
	DeltaEnvelope,
	DurableEnvelope,
	DurableEvent,
	SessionState,
	Turn,
} from "@superset/chat/protocol";
import { mergeTextChunks } from "./utils/mergeTextChunks";

export interface SqlCursor<T> {
	toArray(): T[];
}

export interface Sql {
	exec<T = Record<string, unknown>>(
		query: string,
		...bindings: unknown[]
	): SqlCursor<T>;
}

export type AcpUpdate = { sessionUpdate: string } & Record<string, unknown>;

/** One step's writes, appended at most once per `stepKey`. */
export interface AppendInput {
	stepKey: string;
	turnId: string;
	turnStart?: { startedAtMs: number };
	acp?: AcpUpdate[];
	transcript?: unknown[];
	turnEnd?: Turn;
}

/** A message sent to the session from outside a step: kept once per id until a step reads it. */
export interface MessageInput {
	messageId: string;
	text: string;
}

export interface InboxMessage {
	id: string;
	text: string;
}

export interface AppendResult {
	duplicate: boolean;
	deleted?: true;
	envelopes: DurableEnvelope[];
	deltas: DeltaEnvelope[];
}

export interface TranscriptRow {
	seq: number;
	stepKey: string;
	entry: unknown;
}

export type EventsSince =
	| { reset: "epoch_changed" | "invalid_cursor" }
	| { envelopes: DurableEnvelope[]; more: boolean };

/** Newest first by page, oldest first within one, as chat-v3's `getItems` pages. */
export type EventsBefore =
	| { reset: "epoch_changed" | "invalid_cursor" }
	| { envelopes: DurableEnvelope[]; nextBefore: Cursor | null };

export interface SessionHead {
	cursor: Cursor | null;
	session: SessionState | null;
	updatedAt: number | null;
}

/** How long an archived session's log is kept after the archive or its last write, whichever is later. */
export const ARCHIVED_LOG_KEPT_MS = 30 * 24 * 60 * 60_000;

const HARNESS = "agent-harness";
const MAX_VALUE_CHARS = 1_500_000;
/** A Durable Object's reply may have 32 MiB, and one character takes up to three bytes. */
export const MAX_PAGE_CHARS = 8_000_000;

/**
 * The durable record of one agent session: the raw ACP updates, the chat-v3
 * events clients read (derived from those updates), and the pi transcript the
 * model reads. Writes come from one worker; every write is keyed by its step
 * so a retried activity never appends twice.
 */
export class AgentSessionLog {
	private ready = false;
	private mapper: { turnId: string; mapper: AcpEventMapper } | null = null;

	constructor(
		private readonly sql: Sql,
		private readonly transaction: (fn: () => void) => void,
		private readonly sessionId: string,
		private readonly now: () => number = Date.now,
	) {}

	epoch(): string {
		this.ensureSchema();
		const [row] = this.sql
			.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'epoch'")
			.toArray();
		if (row) return row.value;
		const epoch = crypto.randomUUID();
		this.sql.exec("INSERT INTO meta (key, value) VALUES ('epoch', ?)", epoch);
		return epoch;
	}

	/** A deleted log stays empty: a step still at work must not bring it back. */
	markDeleted(): void {
		this.ensureSchema();
		this.sql.exec(
			"INSERT OR REPLACE INTO meta (key, value) VALUES ('deleted', ?)",
			String(this.now()),
		);
	}

	isDeleted(): boolean {
		this.ensureSchema();
		return (
			this.sql.exec("SELECT 1 FROM meta WHERE key = 'deleted'").toArray()
				.length > 0
		);
	}

	/** The session has ended: its log expires. A session that ends again starts the wait again. */
	archive(): void {
		if (this.isDeleted()) return;
		this.sql.exec(
			"INSERT OR REPLACE INTO meta (key, value) VALUES ('archived', ?)",
			String(this.now()),
		);
	}

	/** When the log is to be deleted; null while its session is open. Each later write moves it on, so a helper that works again keeps its log. */
	expiresAt(): number | null {
		if (this.isDeleted()) return null;
		const [archived] = this.sql
			.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'archived'")
			.toArray();
		if (!archived) return null;
		const [last] = this.sql
			.exec<{ at: number }>(
				`SELECT max(
					coalesce((SELECT at FROM steps ORDER BY rowid DESC LIMIT 1), 0),
					coalesce((SELECT at FROM inbox ORDER BY seq DESC LIMIT 1), 0)
				) AS at`,
			)
			.toArray();
		return (
			Math.max(Number(archived.value), last?.at ?? 0) + ARCHIVED_LOG_KEPT_MS
		);
	}

	appendMessage(input: MessageInput): { duplicate: boolean; deleted?: true } {
		if (this.isDeleted()) return { duplicate: false, deleted: true };
		const added = this.sql
			.exec(
				"INSERT INTO inbox (message_id, text, at) VALUES (?, ?, ?) ON CONFLICT (message_id) DO NOTHING RETURNING seq",
				input.messageId,
				input.text,
				this.now(),
			)
			.toArray();
		return { duplicate: added.length === 0 };
	}

	/** The messages no step has read yet, oldest first. */
	inbox(): InboxMessage[] {
		this.ensureSchema();
		return this.sql
			.exec<{ message_id: string; text: string }>(
				"SELECT message_id, text FROM inbox WHERE read_at IS NULL ORDER BY seq",
			)
			.toArray()
			.map((row) => ({ id: row.message_id, text: row.text }));
	}

	markRead(messageIds: string[]): void {
		this.ensureSchema();
		for (const id of messageIds)
			this.sql.exec(
				"UPDATE inbox SET read_at = ? WHERE message_id = ? AND read_at IS NULL",
				this.now(),
				id,
			);
	}

	append(input: AppendInput): AppendResult {
		if (this.isDeleted())
			return { duplicate: false, deleted: true, envelopes: [], deltas: [] };
		const [seen] = this.sql
			.exec("SELECT 1 FROM steps WHERE step_key = ?", input.stepKey)
			.toArray();
		if (seen) return { duplicate: true, envelopes: [], deltas: [] };

		const epoch = this.epoch();
		const ts = this.now();
		const envelopes: DurableEnvelope[] = [];
		const deltas: DeltaEnvelope[] = [];
		try {
			this.transaction(() => {
				this.sql.exec(
					"INSERT INTO steps (step_key, at) VALUES (?, ?)",
					input.stepKey,
					ts,
				);
				for (const entry of input.transcript ?? []) {
					this.sql.exec(
						"INSERT INTO transcript (step_key, entry) VALUES (?, ?)",
						input.stepKey,
						boundedJson(entry),
					);
				}
				const mapper = this.mapperFor(input.turnId);
				const outputs: MappedOutput[] = [];
				if (input.turnStart) {
					outputs.push(
						mapper.startTurn(input.turnId, input.turnStart.startedAtMs),
					);
				}
				for (const update of input.acp ?? [])
					outputs.push(mapper.apply(update, input.turnId));
				if (input.turnEnd) {
					outputs.push(mapper.endTurn(input.turnEnd));
					this.trimAcp(input.turnId);
				} else this.keepAcp(input);

				for (const out of outputs) {
					for (const event of out.events) {
						const [row] = this.sql
							.exec<{ seq: number }>(
								"INSERT INTO events (epoch, ts, event_json) VALUES (?, ?, ?) RETURNING seq",
								epoch,
								ts,
								boundedJson(event),
							)
							.toArray();
						envelopes.push(
							this.envelope({ epoch, seq: row?.seq ?? 0 }, ts, event),
						);
					}
					for (const delta of out.deltas) {
						deltas.push({ v: 1, sessionId: this.sessionId, ts, delta });
					}
				}
			});
		} catch (error) {
			this.mapper = null;
			throw error;
		}
		if (input.turnEnd) this.mapper = null;
		return { duplicate: false, envelopes, deltas };
	}

	eventsSince(since: Cursor | null, limit = 500): EventsSince {
		const epoch = this.epoch();
		if (since && since.epoch !== epoch) return { reset: "epoch_changed" };
		const after = since?.seq ?? 0;
		const { rows, more } = this.page<{
			seq: number;
			ts: number;
			event_json: string;
		}>(
			{
				rows: "SELECT seq, ts, event_json FROM events WHERE epoch = ? AND seq > ?",
				text: "event_json",
				order: "ASC",
				limit,
			},
			epoch,
			after,
		);
		return {
			more,
			envelopes: rows.map((row) =>
				this.envelope(
					{ epoch, seq: row.seq },
					row.ts,
					JSON.parse(row.event_json) as DurableEvent,
				),
			),
		};
	}

	eventsBefore(before: Cursor | null, limit = 200): EventsBefore {
		const epoch = this.epoch();
		if (before && before.epoch !== epoch) return { reset: "epoch_changed" };
		const { rows, more } = this.page<{
			seq: number;
			ts: number;
			event_json: string;
		}>(
			{
				rows: "SELECT seq, ts, event_json FROM events WHERE epoch = ? AND seq < ?",
				text: "event_json",
				order: "DESC",
				limit,
			},
			epoch,
			before?.seq ?? Number.MAX_SAFE_INTEGER,
		);
		const page = rows.reverse();
		const oldest = page[0];
		return {
			envelopes: page.map((row) =>
				this.envelope(
					{ epoch, seq: row.seq },
					row.ts,
					JSON.parse(row.event_json) as DurableEvent,
				),
			),
			nextBefore: more && oldest ? { epoch, seq: oldest.seq } : null,
		};
	}

	head(): SessionHead {
		const epoch = this.epoch();
		const [last] = this.sql
			.exec<{ seq: number; ts: number }>(
				"SELECT seq, ts FROM events WHERE epoch = ? ORDER BY seq DESC LIMIT 1",
				epoch,
			)
			.toArray();
		const [state] = this.sql
			.exec<{ event_json: string }>(
				`SELECT event_json FROM events WHERE epoch = ? AND event_json LIKE '{"type":"session"%' ORDER BY seq DESC LIMIT 1`,
				epoch,
			)
			.toArray();
		return {
			cursor: last ? { epoch, seq: last.seq } : null,
			session: state
				? (JSON.parse(state.event_json) as { session: SessionState }).session
				: null,
			updatedAt: last?.ts ?? null,
		};
	}

	transcript(
		query: {
			afterSeq?: number;
			stepKey?: string;
			turnId?: string;
			limit?: number;
		} = {},
	): TranscriptRow[] {
		this.ensureSchema();
		const rows = query.stepKey
			? this.sql
					.exec<{ seq: number; step_key: string; entry: string }>(
						"SELECT seq, step_key, entry FROM transcript WHERE step_key = ? ORDER BY seq",
						query.stepKey,
					)
					.toArray()
			: this.page<{ seq: number; step_key: string; entry: string }>(
					{
						rows: `SELECT seq, step_key, entry FROM transcript WHERE seq > ?${query.turnId ? " AND substr(step_key, 1, ?) = ?" : ""}`,
						text: "entry",
						order: "ASC",
						limit: query.limit ?? 1_000,
					},
					query.afterSeq ?? 0,
					...(query.turnId
						? [query.turnId.length + 1, `${query.turnId}:`]
						: []),
				).rows;
		return rows.map((row) => ({
			seq: row.seq,
			stepKey: row.step_key,
			entry: JSON.parse(row.entry),
		}));
	}

	/** Up to `limit` rows, at least one, cut once their `text` column passes MAX_PAGE_CHARS together. */
	private page<T>(
		query: {
			rows: string;
			text: string;
			order: "ASC" | "DESC";
			limit: number;
		},
		...bindings: unknown[]
	): { rows: T[]; more: boolean } {
		const { text, order, limit } = query;
		const found = this.sql
			.exec<T & { found: number }>(
				`SELECT * FROM (
					SELECT *,
						count(*) OVER () AS found,
						sum(length(${text})) OVER (ORDER BY seq ${order}) - length(${text}) AS chars_before
					FROM (${query.rows} ORDER BY seq ${order} LIMIT ?)
				) WHERE chars_before < ? ORDER BY seq ${order}`,
				...bindings,
				limit + 1,
				MAX_PAGE_CHARS,
			)
			.toArray();
		const rows = found.slice(0, limit);
		return { rows, more: (found[0]?.found ?? 0) > rows.length };
	}

	private envelope(
		cursor: Cursor,
		ts: number,
		event: DurableEvent,
	): DurableEnvelope {
		return { v: 1, sessionId: this.sessionId, ts, cursor, event };
	}

	private keepAcp(input: AppendInput): void {
		for (const update of mergeTextChunks(input.acp ?? []))
			this.sql.exec(
				"INSERT INTO acp (turn_id, step_key, update_json) VALUES (?, ?, ?)",
				input.turnId,
				input.stepKey,
				boundedJson(update),
			);
	}

	/**
	 * The ACP rows only rebuild an open turn, so an ended one drops them. What a
	 * late step of it could still add to stays until the next turn ends: the
	 * tool calls with no result, and the last message that has an id.
	 */
	private trimAcp(endedTurnId: string): void {
		this.sql.exec("DELETE FROM acp WHERE turn_id <> ?", endedTurnId);
		this.sql.exec(
			`WITH turn AS (
				SELECT seq,
					json_extract(update_json, '$.toolCallId') AS call_id,
					json_extract(update_json, '$.messageId') AS message_id,
					json_extract(update_json, '$.status') AS status
				FROM acp WHERE turn_id = ?
			)
			DELETE FROM acp WHERE seq IN (
				SELECT seq FROM turn
				WHERE (call_id IS NULL OR call_id IN (
					SELECT call_id FROM turn WHERE status IN ('completed', 'failed')
				))
				AND message_id IS NOT coalesce(
					(SELECT message_id FROM turn WHERE message_id IS NOT NULL ORDER BY seq DESC LIMIT 1),
					''
				)
			)`,
			endedTurnId,
		);
	}

	private mapperFor(turnId: string): AcpEventMapper {
		if (this.mapper?.turnId === turnId) return this.mapper.mapper;
		const mapper = new AcpEventMapper({
			harness: HARNESS,
			now: this.now,
			initialSession: this.head().session,
		});
		const rows = this.sql
			.exec<{ update_json: string }>(
				"SELECT update_json FROM acp WHERE turn_id = ? ORDER BY seq",
				turnId,
			)
			.toArray();
		for (const row of rows) {
			const update = JSON.parse(row.update_json) as AcpUpdate;
			// The session head has the latest title even if a raw row was truncated.
			if (update.sessionUpdate === "session_info_update") continue;
			mapper.apply(update, turnId);
		}
		this.mapper = { turnId, mapper };
		return mapper;
	}

	private ensureSchema(): void {
		if (this.ready) return;
		this.sql.exec(
			"CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
		);
		this.sql.exec(
			"CREATE TABLE IF NOT EXISTS steps (step_key TEXT PRIMARY KEY, at INTEGER NOT NULL)",
		);
		this.sql.exec(
			"CREATE TABLE IF NOT EXISTS acp (seq INTEGER PRIMARY KEY AUTOINCREMENT, turn_id TEXT NOT NULL, step_key TEXT NOT NULL, update_json TEXT NOT NULL)",
		);
		this.sql.exec("CREATE INDEX IF NOT EXISTS acp_turn ON acp (turn_id, seq)");
		this.sql.exec(
			"CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, epoch TEXT NOT NULL, ts INTEGER NOT NULL, event_json TEXT NOT NULL)",
		);
		this.sql.exec(
			"CREATE TABLE IF NOT EXISTS transcript (seq INTEGER PRIMARY KEY AUTOINCREMENT, step_key TEXT NOT NULL, entry TEXT NOT NULL)",
		);
		this.sql.exec(
			"CREATE TABLE IF NOT EXISTS inbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, message_id TEXT NOT NULL UNIQUE, text TEXT NOT NULL, at INTEGER NOT NULL, read_at INTEGER)",
		);
		this.ready = true;
	}
}

function boundedJson(value: unknown): string {
	const json = JSON.stringify(value);
	if (json.length <= MAX_VALUE_CHARS) return json;
	const record = value as Record<string, unknown>;
	return JSON.stringify({
		...("sessionUpdate" in record
			? { sessionUpdate: record.sessionUpdate }
			: {}),
		...("toolCallId" in record ? { toolCallId: record.toolCallId } : {}),
		...("status" in record ? { status: record.status } : {}),
		truncated: true,
	});
}
