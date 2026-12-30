import type { DurableEnvelope, DurableEvent } from "../../protocol";
import { normalizeStoredItem } from "../mcpTool/mcpTool";

/** `version` is the seq of the newest state of the item or turn; an older API does not send it. */
export interface StoredEvent {
	seq: number;
	version?: number;
	event: DurableEvent;
}

export type StoredEnvelope = DurableEnvelope & { version?: number };

/** What the reducer makes of an item, made once, so a rebuilt snapshot holds the same objects. */
function normalized(event: DurableEvent): DurableEvent {
	if (event.type !== "item") return event;
	const { item, turnId } = event;
	const stored = normalizeStoredItem({ item, turnId }, undefined);
	return stored.item === item ? event : { type: "item", ...stored };
}

/** A page of `chatHistory.events` as the envelopes the live chat reduces. */
export function storedEnvelopes(
	sessionId: string,
	epoch: string,
	events: readonly StoredEvent[],
): StoredEnvelope[] {
	return events.map(({ seq, version, event }) => ({
		v: 1,
		sessionId,
		ts: 0,
		cursor: { epoch, seq },
		event: normalized(event),
		...(version === undefined ? {} : { version }),
	}));
}
