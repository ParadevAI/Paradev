import type { OutboxEntry } from "../../../../core";

const stashed = new Map<string, OutboxEntry[]>();

export function stashOutbox(
	sessionId: string,
	entries: readonly OutboxEntry[],
): void {
	if (entries.length === 0) stashed.delete(sessionId);
	else stashed.set(sessionId, [...entries]);
}

export function takeStashedOutbox(sessionId: string): OutboxEntry[] {
	const entries = stashed.get(sessionId) ?? [];
	stashed.delete(sessionId);
	return entries;
}
