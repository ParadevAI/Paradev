import type { DurableEnvelope, DurableEvent, ToolCall } from "../../protocol";
import { hasOmittedBody } from "../outline";
import {
	emptySnapshot,
	reduceMany,
	type SessionSnapshot,
} from "../reducer/reducer";
import { storedEnvelopes } from "./storedEnvelopes";

/** Enough to fill a phone's screen; the first page replaces it after it shows. */
export const STORED_OPENING_PAGE = 40;
export const STORED_FIRST_PAGE = 200;
export const STORED_OLDER_PAGE = 200;
export const STORED_MAX_EVENTS = 5000;
const STORED_EAGER_PAGE = 1000;

export interface StoredEventsPage {
	epoch: string | null;
	events: readonly { seq: number; event: DurableEvent }[];
	nextBeforeSeq: number | null;
}

export type FetchStoredPage = (
	beforeSeq: number | undefined,
	limit: number,
) => Promise<StoredEventsPage>;

export interface StoredChat {
	chatSessionId: string;
	epoch: string;
	envelopes: readonly DurableEnvelope[];
	snapshot: SessionSnapshot;
	nextBeforeSeq: number | null;
	/** Older events can still be loaded. */
	hasOlder: boolean;
	/** More history than the cap: only the newest part shows. */
	truncated: boolean;
}

function storedChat(
	chatSessionId: string,
	epoch: string,
	envelopes: readonly DurableEnvelope[],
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

function toolCallOf(envelope: DurableEnvelope | undefined): ToolCall | null {
	return envelope?.event.type === "item" &&
		envelope.event.item.kind === "tool_call"
		? (envelope.event.item as ToolCall)
		: null;
}

function lacksBodies(stored: StoredChat): boolean {
	return stored.envelopes.some((envelope) => {
		const call = toolCallOf(envelope);
		return call !== null && hasOmittedBody(call);
	});
}

/** An outlined page with the bodies `kept` already had, for each call that did not change since. */
export function withKeptBodies(
	fresh: StoredChat,
	kept: StoredChat | null | undefined,
): StoredChat {
	if (
		!kept ||
		kept.chatSessionId !== fresh.chatSessionId ||
		kept.epoch !== fresh.epoch ||
		!lacksBodies(fresh)
	) {
		return fresh;
	}
	const bySeq = new Map(
		kept.envelopes.map((envelope) => [envelope.cursor.seq, envelope]),
	);
	return storedChat(
		fresh.chatSessionId,
		fresh.epoch,
		fresh.envelopes.map((envelope) => {
			const outlined = toolCallOf(envelope);
			if (!outlined || !hasOmittedBody(outlined)) return envelope;
			const before = bySeq.get(envelope.cursor.seq);
			const full = toolCallOf(before);
			return before &&
				full &&
				full.id === outlined.id &&
				!hasOmittedBody(full) &&
				outlined.status !== "running" &&
				full.completedAtMs === outlined.completedAtMs
				? before
				: envelope;
		}),
		fresh.nextBeforeSeq,
	);
}

/** Whether showing `fresh` over `kept` leaves no events missing between them. */
export function reachesKept(
	fresh: StoredChat,
	kept: StoredChat | null | undefined,
): boolean {
	const cut = fresh.nextBeforeSeq;
	return (
		!kept ||
		cut === null ||
		(kept.chatSessionId === fresh.chatSessionId &&
			kept.epoch === fresh.epoch &&
			kept.envelopes.some((envelope) => envelope.cursor.seq >= cut))
	);
}

/** Every event of the chat is here, with its body. */
export function isWholeChat(stored: StoredChat): boolean {
	return stored.nextBeforeSeq === null && !lacksBodies(stored);
}

/**
 * A reread newest page with the older pages `kept` already had. They stay
 * only when they reach the new page, so no events are missing between them.
 */
export function withLoadedOlder(
	fresh: StoredChat,
	kept: StoredChat | null | undefined,
): StoredChat {
	const cut = fresh.nextBeforeSeq;
	if (cut === null || !kept || !reachesKept(fresh, kept)) return fresh;
	const older = kept.envelopes.filter((envelope) => envelope.cursor.seq < cut);
	if (older.length === 0) return fresh;
	return storedChat(
		fresh.chatSessionId,
		fresh.epoch,
		[...older, ...fresh.envelopes],
		kept.nextBeforeSeq,
	);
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

/** `latest` with `older` in front, or `latest` unchanged when it no longer starts where `older` ends. */
export function withOlderPage(
	latest: StoredChat,
	older: OlderStoredPage | null,
): StoredChat {
	if (
		!older ||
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
		stored = withOlderPage(
			stored,
			await fetchOlderStoredPage(stored, fetchPage, STORED_EAGER_PAGE),
		);
	}
	return stored;
}
