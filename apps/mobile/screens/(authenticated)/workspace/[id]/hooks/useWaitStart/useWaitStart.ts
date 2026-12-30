import {
	createContext,
	type RefObject,
	useContext,
	useEffect,
	useState,
} from "react";
import { LoadClockContext } from "../useLoadClock";

const HAND_OVER_MS = 1_000;

/** `leftAt` is null while the wait is on screen. */
export type Wait = { startedAt: number; leftAt: number | null };

/** The screen's last wait, so the view that takes over continues it. */
export const WaitContext = createContext<RefObject<Wait | null> | null>(null);

/** A wait that follows another at once is the same wait; one for another chat, or after content showed, is new. */
export function nextWaitStart(
	last: Wait | null,
	openedAt: number | null,
	now: number,
): number {
	if (!last || (openedAt !== null && last.startedAt < openedAt)) return now;
	const handedOver = last.leftAt === null || now - last.leftAt <= HAND_OVER_MS;
	return handedOver ? last.startedAt : now;
}

export function useWaitStart(): { startedAt: number; continued: boolean } {
	const wait = useContext(WaitContext);
	const openedAt = useContext(LoadClockContext);
	const [start] = useState(() => {
		const now = Date.now();
		const startedAt = nextWaitStart(wait?.current ?? null, openedAt, now);
		return { startedAt, continued: startedAt !== now };
	});
	useEffect(() => {
		if (!wait) return;
		wait.current = { startedAt: start.startedAt, leftAt: null };
		return () => {
			wait.current = { startedAt: start.startedAt, leftAt: Date.now() };
		};
	}, [wait, start]);
	return start;
}
