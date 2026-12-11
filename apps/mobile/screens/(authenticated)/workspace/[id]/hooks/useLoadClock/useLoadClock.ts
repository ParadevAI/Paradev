import { createContext, useState } from "react";

/** When the open chat started to load; the chat views swap, but its load delay runs once. */
export const LoadClockContext = createContext<number | null>(null);

export function useLoadClock(key: string | null): number | null {
	const [clock, setClock] = useState(() => ({ key, at: Date.now() }));
	if (clock.key === key) return key === null ? null : clock.at;
	const next = { key, at: Date.now() };
	setClock(next);
	return key === null ? null : next.at;
}
