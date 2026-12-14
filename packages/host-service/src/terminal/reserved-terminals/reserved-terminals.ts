const reserved = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Keeps a lost terminal from respawning as a plain shell while its owner
 * starts it again under the same id. Ends on release or after `ttlMs`, so a
 * pane is never kept waiting by an owner that never comes.
 */
export function reserveTerminal(terminalId: string, ttlMs: number): () => void {
	clearTimeout(reserved.get(terminalId));
	const timer = setTimeout(() => releaseTerminal(terminalId, timer), ttlMs);
	timer.unref?.();
	reserved.set(terminalId, timer);
	return () => releaseTerminal(terminalId, timer);
}

function releaseTerminal(
	terminalId: string,
	timer: ReturnType<typeof setTimeout>,
): void {
	if (reserved.get(terminalId) !== timer) return;
	clearTimeout(timer);
	reserved.delete(terminalId);
}

export function isTerminalReserved(terminalId: string): boolean {
	return reserved.has(terminalId);
}
