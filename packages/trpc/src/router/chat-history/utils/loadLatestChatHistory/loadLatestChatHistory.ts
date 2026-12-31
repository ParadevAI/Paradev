import type { DurableEvent, Item, Turn } from "@superset/chat/protocol";
import { db } from "@superset/db/client";
import {
	chatItems,
	chatTurns,
	type SelectChatSession,
} from "@superset/db/schema";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";

/** `seq` is where the item or turn first appeared, `version` the seq of its newest state. */
type StoredEvent = { seq: number; version: number; event: DurableEvent };

const PERMISSION_MARKER = "%[paradev:missing-permission%";

/**
 * A tool call's body with only what its outline is made from, so the rest of a
 * large page never leaves the database. A body of another shape is left whole.
 */
const bodyForOutline = sql<Record<string, unknown>>`case
	when ${chatItems.kind} = 'tool_call'
		and jsonb_typeof(${chatItems.body}->'content') = 'array'
		and jsonb_typeof(${chatItems.body}->'title') = 'string'
	then (${chatItems.body} - '{rawInput,rawOutput,content}'::text[]) || jsonb_build_object(
		'content', case when ${chatItems.body}->>'content' like ${PERMISSION_MARKER}
			then ${chatItems.body}->'content' else '[]'::jsonb end,
		'rawOutput', case when ${chatItems.body}->>'rawOutput' like ${PERMISSION_MARKER}
			then ${chatItems.body}->'rawOutput'
			else jsonb_build_object('isError', ${chatItems.body}#>'{rawOutput,isError}') end)
	else ${chatItems.body} end`;

/**
 * The newest `limit` events of a stored chat before `beforeSeq`, in the order
 * it shows. A turn that began before the page but owns items on it comes
 * along, so every item shown has its turn. `nextBeforeSeq` is where an older
 * page starts, or null when there is none. With `outline`, tool call bodies are
 * cut to what `outlineEvents` reads.
 */
export async function loadLatestChatHistory(
	session: SelectChatSession,
	page: { beforeSeq?: number; limit: number; outline?: boolean },
): Promise<{ events: StoredEvent[]; nextBeforeSeq: number | null }> {
	const { beforeSeq } = page;
	const [items, turns] = await Promise.all([
		db
			.select({
				firstSeq: chatItems.firstSeq,
				seq: chatItems.seq,
				turnId: chatItems.turnId,
				body: page.outline ? bodyForOutline : chatItems.body,
			})
			.from(chatItems)
			.where(
				and(
					eq(chatItems.sessionId, session.id),
					beforeSeq === undefined
						? undefined
						: lt(chatItems.firstSeq, beforeSeq),
				),
			)
			.orderBy(desc(chatItems.firstSeq))
			.limit(page.limit),
		db
			.select({
				firstSeq: chatTurns.firstSeq,
				seq: chatTurns.seq,
				turnId: chatTurns.turnId,
				body: chatTurns.body,
			})
			.from(chatTurns)
			.where(
				and(
					eq(chatTurns.sessionId, session.id),
					beforeSeq === undefined
						? undefined
						: lt(chatTurns.firstSeq, beforeSeq),
				),
			)
			.orderBy(desc(chatTurns.firstSeq))
			.limit(page.limit),
	]);

	const newest = [
		...items.map((row) => ({ seq: row.firstSeq, item: row })),
		...turns.map((row) => ({ seq: row.firstSeq, turn: row })),
	]
		.sort((a, b) => b.seq - a.seq)
		.slice(0, page.limit);
	const full = newest.length === page.limit;

	const shownTurns = new Set(
		newest.flatMap((entry) => ("turn" in entry ? [entry.turn.turnId] : [])),
	);
	const missingTurnIds = [
		...new Set(
			newest.flatMap((entry) =>
				"item" in entry && !shownTurns.has(entry.item.turnId)
					? [entry.item.turnId]
					: [],
			),
		),
	];
	const earlierTurns =
		missingTurnIds.length > 0
			? await db
					.select({
						firstSeq: chatTurns.firstSeq,
						seq: chatTurns.seq,
						body: chatTurns.body,
					})
					.from(chatTurns)
					.where(
						and(
							eq(chatTurns.sessionId, session.id),
							inArray(chatTurns.turnId, missingTurnIds),
						),
					)
			: [];

	const events: StoredEvent[] = [
		...earlierTurns.map((row) => ({
			seq: row.firstSeq,
			version: row.seq,
			event: { type: "turn" as const, turn: row.body as Turn },
		})),
		...newest.map((entry) =>
			"item" in entry
				? {
						seq: entry.seq,
						version: entry.item.seq,
						event: {
							type: "item" as const,
							item: entry.item.body as Item,
							turnId: entry.item.turnId,
						},
					}
				: {
						seq: entry.seq,
						version: entry.turn.seq,
						event: { type: "turn" as const, turn: entry.turn.body as Turn },
					},
		),
	].sort((a, b) => a.seq - b.seq);

	return {
		events,
		nextBeforeSeq: full ? (newest.at(-1)?.seq ?? null) : null,
	};
}
