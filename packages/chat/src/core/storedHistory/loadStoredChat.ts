import type { DurableEvent } from "../../protocol";
import {
	emptySnapshot,
	reduceMany,
	type SessionSnapshot,
} from "../reducer/reducer";
import { storedEnvelopes } from "./storedEnvelopes";

const MAX_PAGES = 5;

export interface StoredEventsPage {
	epoch: string | null;
	events: readonly { seq: number; event: DurableEvent }[];
	nextBeforeSeq: number | null;
}

/**
 * A chat as the database holds it, built the way the live chat builds its own.
 * A long chat keeps its newest events, the part a person reads first.
 */
export async function loadStoredChat(
	chatSessionId: string,
	fetchPage: (beforeSeq: number | undefined) => Promise<StoredEventsPage>,
): Promise<{ snapshot: SessionSnapshot; truncated: boolean } | null> {
	const pages: ReturnType<typeof storedEnvelopes>[] = [];
	let beforeSeq: number | undefined;
	let truncated = false;
	for (let page = 0; page < MAX_PAGES; page += 1) {
		const result = await fetchPage(beforeSeq);
		if (!result.epoch) return null;
		pages.unshift(storedEnvelopes(chatSessionId, result.epoch, result.events));
		truncated = result.nextBeforeSeq !== null;
		if (!truncated) break;
		beforeSeq = result.nextBeforeSeq ?? undefined;
	}
	const envelopes = pages.flat();
	if (envelopes.length === 0) return null;
	return { snapshot: reduceMany(emptySnapshot(), envelopes), truncated };
}
