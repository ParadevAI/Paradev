import type { DurableEnvelope, DurableEvent } from "../../protocol";
import {
	emptySnapshot,
	reduceMany,
	type SessionSnapshot,
} from "../reducer/reducer";
import { storedEnvelopes } from "./storedEnvelopes";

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

/**
 * A reread newest page with the older pages `kept` already had. They stay
 * only when they reach the new page, so no events are missing between them.
 */
export function withLoadedOlder(
	fresh: StoredChat,
	kept: StoredChat | null | undefined,
): StoredChat {
	const cut = fresh.nextBeforeSeq;
	if (
		cut === null ||
		!kept ||
		kept.chatSessionId !== fresh.chatSessionId ||
		kept.epoch !== fresh.epoch ||
		!kept.envelopes.some((envelope) => envelope.cursor.seq >= cut)
	) {
		return fresh;
	}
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
