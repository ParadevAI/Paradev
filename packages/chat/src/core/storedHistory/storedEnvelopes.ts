import type { DurableEnvelope, DurableEvent } from "../../protocol";

/** A page of `chatHistory.events` as the envelopes the live chat reduces. */
export function storedEnvelopes(
	sessionId: string,
	epoch: string,
	events: readonly { seq: number; event: DurableEvent }[],
): DurableEnvelope[] {
	return events.map(({ seq, event }) => ({
		v: 1,
		sessionId,
		ts: 0,
		cursor: { epoch, seq },
		event,
	}));
}
