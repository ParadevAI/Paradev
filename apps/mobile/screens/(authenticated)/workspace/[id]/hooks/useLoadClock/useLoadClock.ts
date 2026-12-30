import { createContext, useState } from "react";
import type { ChatOpenMoment } from "../../utils/chatOpenStart";

/** When the open chat started to load; the chat views swap, but its load delay runs once. */
export const LoadClockContext = createContext<number | null>(null);

export interface LoadClock extends ChatOpenMoment {
	key: string | null;
	startedFrom: "press" | "mount" | "switch";
}

const readClocks = (): ChatOpenMoment => ({
	at: Date.now(),
	mark: performance.now(),
});

/** A chat picked after the screen opened keeps the screen's start; only a switch between chats starts again. */
export function nextLoadClock(
	clock: LoadClock,
	key: string | null,
	now: () => ChatOpenMoment,
): LoadClock {
	if (clock.key === key) return clock;
	if (clock.key === null) return { ...clock, key };
	return { ...now(), key, startedFrom: "switch" };
}

/** The same object until the chat changes. */
export function useLoadClock(
	key: string | null,
	press: ChatOpenMoment | null = null,
): LoadClock {
	const [clock, setClock] = useState<LoadClock>(() => ({
		...(press ?? readClocks()),
		key,
		startedFrom: press ? "press" : "mount",
	}));
	const next = nextLoadClock(clock, key, readClocks);
	if (next !== clock) setClock(next);
	return next;
}
