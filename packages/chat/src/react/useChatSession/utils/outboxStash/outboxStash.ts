import type { OutboxEntry } from "../../../../core";

const MAX_STASHED_SESSIONS = 20;

const stashed = new Map<string, OutboxEntry[]>();

export function stashOutbox(
	sessionId: string,
	entries: readonly OutboxEntry[],
): void {
	stashed.delete(sessionId);
	if (entries.length === 0) return;
	stashed.set(sessionId, [...entries]);
	for (const oldest of stashed.keys()) {
		if (stashed.size <= MAX_STASHED_SESSIONS) break;
		stashed.delete(oldest);
	}
}

export function takeStashedOutbox(sessionId: string): OutboxEntry[] {
	const entries = stashed.get(sessionId) ?? [];
	stashed.delete(sessionId);
	return entries;
}

/** True when the session's next mount sends this prompt, so nothing else should recover it. */
export function keepsUnsentPrompt(
	sessionId: string,
	clientId: string,
): boolean {
	return (
		stashed.get(sessionId)?.some((entry) => entry.clientId === clientId) ===
		true
	);
}
