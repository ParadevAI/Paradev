import {
	emptySnapshot,
	reduceMany,
	type SessionSnapshot,
} from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";

export function storedChatSnapshot(
	sessionId: string,
	epoch: string | null,
	events: readonly { seq: number; event: DurableEvent }[],
): SessionSnapshot | null {
	if (!epoch || events.length === 0) return null;
	return reduceMany(
		emptySnapshot(),
		events.map(({ seq, event }) => ({
			v: 1,
			sessionId,
			ts: 0,
			cursor: { epoch, seq },
			event,
		})),
	);
}
