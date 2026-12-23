import { createContext, useState } from "react";

/** When the open chat started to load; the chat views swap, but its load delay runs once. */
export const LoadClockContext = createContext<number | null>(null);

export type LoadClock = { key: string | null; at: number };

/** A chat picked after the screen opened keeps the screen's start; only a switch between chats starts again. */
export function nextLoadClock(
	clock: LoadClock,
	key: string | null,
	now: number,
): LoadClock {
	if (clock.key === key) return clock;
	return { key, at: clock.key === null ? clock.at : now };
}

export function useLoadClock(
	key: string | null,
	startedAt: number | null = null,
): number {
	const [clock, setClock] = useState<LoadClock>(() => ({
		key,
		at: startedAt ?? Date.now(),
	}));
	const next = nextLoadClock(clock, key, Date.now());
	if (next !== clock) setClock(next);
	return next.at;
}
