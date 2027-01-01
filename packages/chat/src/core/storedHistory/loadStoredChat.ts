import type {
	ApprovalRequest,
	DurableEvent,
	Item,
	ToolCall,
	Turn,
} from "../../protocol";
import { normalizeStoredItem } from "../mcpTool/mcpTool";
import { hasOmittedBody } from "../outline";
import {
	emptySnapshot,
	reduceMany,
	type SessionSnapshot,
	type StoredItem,
} from "../reducer/reducer";
import {
	type StoredEnvelope,
	type StoredEvent,
	storedEnvelopes,
} from "./storedEnvelopes";

/** Enough to fill a phone's screen. */
export const STORED_OPENING_PAGE = 40;
export const STORED_FIRST_PAGE = 200;
export const STORED_OLDER_PAGE = 200;
export const STORED_MAX_EVENTS = 5000;
const STORED_EAGER_PAGE = 1000;

export interface StoredEventsPage {
	epoch: string | null;
	events: readonly StoredEvent[];
	nextBeforeSeq: number | null;
}

export type FetchStoredPage = (
	beforeSeq: number | undefined,
	limit: number,
) => Promise<StoredEventsPage>;

export interface StoredChat {
	chatSessionId: string;
	epoch: string;
	envelopes: readonly StoredEnvelope[];
	snapshot: SessionSnapshot;
	nextBeforeSeq: number | null;
	/** Older events can still be loaded. */
	hasOlder: boolean;
	/** More history than the cap: only the newest part shows. */
	truncated: boolean;
}

export function storedChat(
	chatSessionId: string,
	epoch: string,
	envelopes: readonly StoredEnvelope[],
	nextBeforeSeq: number | null,
): StoredChat {
	const capped = envelopes.length >= STORED_MAX_EVENTS;
	return {
		chatSessionId,
		epoch,
		envelopes,
		snapshot: reduceMany(emptySnapshot(), [...envelopes]),
		nextBeforeSeq,
		hasOlder: nextBeforeSeq !== null && !capped,
		truncated: nextBeforeSeq !== null && capped,
	};
}

/** The newest page of a chat as the database holds it, built the way the live chat builds its own. */
export async function loadStoredFirstPage(
	chatSessionId: string,
	fetchPage: FetchStoredPage,
	limit = STORED_FIRST_PAGE,
): Promise<StoredChat | null> {
	const page = await fetchPage(undefined, limit);
	if (!page.epoch || page.events.length === 0) return null;
	return storedChat(
		chatSessionId,
		page.epoch,
		storedEnvelopes(chatSessionId, page.epoch, page.events),
		page.nextBeforeSeq,
	);
}

function eventKey(event: DurableEvent): string {
	if (event.type === "item") return `item:${event.item.id}`;
	return event.type === "turn" ? `turn:${event.turn.id}` : event.type;
}

/**
 * Nothing about it changes any more, so a page kept from before still shows it
 * right. A turn updates its items in place while it runs, as with a plan.
 */
function isSettled(
	{ event }: StoredEnvelope,
	{ turns }: SessionSnapshot,
): boolean {
	if (event.type === "turn") return (event.turn as Turn).status !== "running";
	if (event.type !== "item") return true;
	if (turns.get(event.turnId)?.status === "running") return false;
	if (event.item.kind === "approval_request")
		return (event.item as ApprovalRequest).status !== "pending";
	return (
		event.item.kind !== "tool_call" ||
		(event.item as ToolCall).status !== "running"
	);
}

/**
 * A reread newest page over what `kept` already had. An event that is still at
 * the version `kept` has stays the same object, with its tool body. The older
 * pages stay only when they reach the new page, so no events are missing
 * between them, and only when all of it is settled: they are not read again.
 */
export function withLoadedOlder(
	fresh: StoredChat,
	kept: StoredChat | null | undefined,
): StoredChat {
	if (
		!kept ||
		kept.chatSessionId !== fresh.chatSessionId ||
		kept.epoch !== fresh.epoch
	) {
		return fresh;
	}
	const held = new Map(
		kept.envelopes.map((envelope) => [eventKey(envelope.event), envelope]),
	);
	const reread = new Set<string>();
	const newest = fresh.envelopes.map((envelope) => {
		const key = eventKey(envelope.event);
		reread.add(key);
		const before = held.get(key);
		return before?.version !== undefined && before.version === envelope.version
			? before
			: envelope;
	});
	const cut = fresh.nextBeforeSeq;
	const older = kept.envelopes.filter(
		({ cursor, event }) =>
			cut !== null && cursor.seq < cut && !reread.has(eventKey(event)),
	);
	const joins =
		cut !== null &&
		(kept.nextBeforeSeq === null || kept.nextBeforeSeq <= cut) &&
		kept.envelopes.some(({ cursor }) => cursor.seq >= cut) &&
		older.every((envelope) => isSettled(envelope, kept.snapshot));
	return storedChat(
		fresh.chatSessionId,
		fresh.epoch,
		joins
			? [...older, ...newest].sort((a, b) => a.cursor.seq - b.cursor.seq)
			: newest,
		joins ? kept.nextBeforeSeq : cut,
	);
}

/** An item as `chatHistory.itemBodies` sends it; `seq` is its version. */
export interface StoredItemBody {
	seq: number;
	turnId: string;
	item: Item;
}

/** `stored` with the bodies that arrived. Only the items that got one change identity. */
export function withStoredBodies(
	stored: StoredChat,
	bodies: readonly StoredItemBody[],
): StoredChat {
	const arrived = new Map(
		bodies
			.filter(({ item }) => !hasOmittedBody(item))
			.map(({ seq, turnId, item }) => [
				item.id,
				{ seq, stored: normalizeStoredItem({ item, turnId }, undefined) },
			]),
	);
	const filled = new Map<string, StoredItem>();
	const envelopes = stored.envelopes.map((envelope) => {
		if (envelope.event.type !== "item") return envelope;
		const { item } = envelope.event;
		const body = arrived.get(item.id);
		if (
			!body ||
			!hasOmittedBody(item) ||
			(envelope.version !== undefined && body.seq < envelope.version)
		) {
			return envelope;
		}
		filled.set(item.id, body.stored);
		return {
			...envelope,
			version: body.seq,
			event: { type: "item" as const, ...body.stored },
		};
	});
	if (filled.size === 0) return stored;
	const items = new Map(stored.snapshot.items);
	for (const [id, entry] of filled) items.set(id, entry);
	return { ...stored, envelopes, snapshot: { ...stored.snapshot, items } };
}

export interface OlderStoredPage {
	epoch: string;
	beforeSeq: number;
	page: StoredEventsPage;
}

/** The page before `stored`, to put in front of whatever the chat holds once it arrives. */
export async function fetchOlderStoredPage(
	stored: StoredChat,
	fetchPage: FetchStoredPage,
	limit = STORED_OLDER_PAGE,
): Promise<OlderStoredPage | null> {
	if (!stored.hasOlder || stored.nextBeforeSeq === null) return null;
	const page = await fetchPage(
		stored.nextBeforeSeq,
		Math.min(limit, STORED_MAX_EVENTS - stored.envelopes.length),
	);
	return { epoch: stored.epoch, beforeSeq: stored.nextBeforeSeq, page };
}

/** The chat started again since `older` was asked for, so its page is of another chat. */
export function hasStartedAgain(older: OlderStoredPage): boolean {
	return older.page.epoch !== older.epoch;
}

/** `latest` with `older` in front, or `latest` unchanged when it no longer starts where `older` ends. */
export function withOlderPage(
	latest: StoredChat,
	older: OlderStoredPage | null,
): StoredChat {
	if (
		!older ||
		hasStartedAgain(older) ||
		latest.epoch !== older.epoch ||
		latest.nextBeforeSeq !== older.beforeSeq
	) {
		return latest;
	}
	return storedChat(
		latest.chatSessionId,
		latest.epoch,
		[
			...storedEnvelopes(latest.chatSessionId, latest.epoch, older.page.events),
			...latest.envelopes,
		],
		older.page.events.length === 0 ? null : older.page.nextBeforeSeq,
	);
}

/** The whole chat up to the cap, for a view with no way to load older pages. */
export async function loadStoredChat(
	chatSessionId: string,
	fetchPage: FetchStoredPage,
	firstPage = STORED_FIRST_PAGE,
): Promise<StoredChat | null> {
	let stored = await loadStoredFirstPage(chatSessionId, fetchPage, firstPage);
	while (stored?.hasOlder) {
		const older = await fetchOlderStoredPage(
			stored,
			fetchPage,
			STORED_EAGER_PAGE,
		);
		stored =
			older && hasStartedAgain(older)
				? await loadStoredFirstPage(chatSessionId, fetchPage, firstPage)
				: withOlderPage(stored, older);
	}
	return stored;
}
