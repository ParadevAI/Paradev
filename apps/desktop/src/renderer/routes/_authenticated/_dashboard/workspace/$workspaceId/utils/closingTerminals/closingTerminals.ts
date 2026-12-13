const STORAGE_KEY = "closing-terminals-v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const ABANDONED_AFTER_MS = 60_000;

interface ClosingTerminal {
	workspaceId: string;
	terminalId: string;
	closedAt: number;
}

function readStored(): ClosingTerminal[] {
	try {
		const parsed: unknown = JSON.parse(
			localStorage.getItem(STORAGE_KEY) ?? "[]",
		);
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(
			(entry: ClosingTerminal) => Date.now() - entry.closedAt < MAX_AGE_MS,
		);
	} catch {
		return [];
	}
}

function writeStored(entries: ClosingTerminal[]): void {
	try {
		if (entries.length === 0) localStorage.removeItem(STORAGE_KEY);
		else localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
	} catch (error) {
		console.warn("[terminal] could not save closing terminals", error);
	}
}

const closing = new Map<string, ClosingTerminal>(
	readStored().map((entry) => [entry.terminalId, entry]),
);
const closedInThisWindow = new Set<string>();
const listeners = new Set<() => void>();
let idsKey = serializeIds();

function serializeIds(): string {
	return JSON.stringify([...closing.keys()].sort());
}

function notify(): void {
	const next = serializeIds();
	if (next === idsKey) return;
	idsKey = next;
	for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
	window.addEventListener("storage", (event) => {
		if (event.key !== STORAGE_KEY) return;
		closing.clear();
		for (const entry of readStored()) closing.set(entry.terminalId, entry);
		notify();
	});
}

/** The pane is gone and the session is kept only until its undo window ends. */
export function markTerminalClosing(
	workspaceId: string,
	terminalId: string,
): void {
	const entry = { workspaceId, terminalId, closedAt: Date.now() };
	closedInThisWindow.add(terminalId);
	closing.set(terminalId, entry);
	writeStored([
		...readStored().filter((stored) => stored.terminalId !== terminalId),
		entry,
	]);
	notify();
}

export function unmarkTerminalClosing(terminalId: string): void {
	closedInThisWindow.delete(terminalId);
	if (!closing.delete(terminalId)) return;
	writeStored(
		readStored().filter((stored) => stored.terminalId !== terminalId),
	);
	notify();
}

export function isTerminalClosing(terminalId: string): boolean {
	return closing.has(terminalId);
}

/**
 * Closes that no open window still owns: the window that started them is gone.
 * A recent close from another window is left to that window.
 */
export function takeAbandonedTerminalCloses(
	workspaceId: string,
	now = Date.now(),
): string[] {
	const taken: string[] = [];
	for (const entry of closing.values()) {
		if (entry.workspaceId !== workspaceId) continue;
		if (closedInThisWindow.has(entry.terminalId)) continue;
		if (now - entry.closedAt < ABANDONED_AFTER_MS) continue;
		closedInThisWindow.add(entry.terminalId);
		taken.push(entry.terminalId);
	}
	return taken;
}

export function msUntilNextAbandonedTerminalClose(
	workspaceId: string,
	now = Date.now(),
): number | null {
	let soonest: number | null = null;
	for (const entry of closing.values()) {
		if (entry.workspaceId !== workspaceId) continue;
		if (closedInThisWindow.has(entry.terminalId)) continue;
		const wait = Math.max(0, entry.closedAt + ABANDONED_AFTER_MS - now);
		soonest = soonest === null ? wait : Math.min(soonest, wait);
	}
	return soonest;
}

export function getClosingTerminalIdsKey(): string {
	return idsKey;
}

export function subscribeClosingTerminals(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
