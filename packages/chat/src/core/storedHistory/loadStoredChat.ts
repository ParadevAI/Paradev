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
): Promise<StoredChat | null> {
	const page = await fetchPage(undefined, STORED_FIRST_PAGE);
	if (!page.epoch || page.events.length === 0) return null;
	return storedChat(
		chatSessionId,
		page.epoch,
		storedEnvelopes(chatSessionId, page.epoch, page.events),
		page.nextBeforeSeq,
	);
}

/** `stored` with the page before it in front. */
export async function loadOlderStoredPage(
	stored: StoredChat,
	fetchPage: FetchStoredPage,
	limit = STORED_OLDER_PAGE,
): Promise<StoredChat> {
	if (!stored.hasOlder || stored.nextBeforeSeq === null) return stored;
	const page = await fetchPage(
		stored.nextBeforeSeq,
		Math.min(limit, STORED_MAX_EVENTS - stored.envelopes.length),
	);
	return storedChat(
		stored.chatSessionId,
		stored.epoch,
		[
			...storedEnvelopes(stored.chatSessionId, stored.epoch, page.events),
			...stored.envelopes,
		],
		page.events.length === 0 ? null : page.nextBeforeSeq,
	);
}

/** The whole chat up to the cap, for a view with no way to load older pages. */
export async function loadStoredChat(
	chatSessionId: string,
	fetchPage: FetchStoredPage,
): Promise<StoredChat | null> {
	let stored = await loadStoredFirstPage(chatSessionId, fetchPage);
	while (stored?.hasOlder) {
		stored = await loadOlderStoredPage(stored, fetchPage, STORED_EAGER_PAGE);
	}
	return stored;
}
