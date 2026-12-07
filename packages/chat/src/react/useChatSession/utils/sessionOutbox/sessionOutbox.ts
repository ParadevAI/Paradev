import { Outbox } from "../../../../core";

const outboxes = new Map<string, Outbox>();

/** The session's one outbox. It outlives the views that mount the session, and goes once it holds nothing and no view sends from it. */
export function sessionOutbox(sessionId: string): Outbox {
	const existing = outboxes.get(sessionId);
	if (existing) return existing;
	const outbox = new Outbox();
	outbox.subscribe(() => {
		if (outbox.isIdle() && outboxes.get(sessionId) === outbox) {
			outboxes.delete(sessionId);
		}
	});
	outboxes.set(sessionId, outbox);
	return outbox;
}

export function holdSessionOutbox(sessionId: string, outbox: Outbox): void {
	if (!outboxes.has(sessionId)) outboxes.set(sessionId, outbox);
}
