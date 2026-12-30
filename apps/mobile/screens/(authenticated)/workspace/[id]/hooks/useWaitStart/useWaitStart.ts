import {
	createContext,
	type RefObject,
	useCallback,
	useContext,
	useEffect,
	useState,
} from "react";
import { LoadClockContext } from "../useLoadClock";

const HAND_OVER_MS = 1_000;

/** `leftAt` is null while the wait is on screen; `drawn` once its loader showed. */
export type Wait = { startedAt: number; leftAt: number | null; drawn: boolean };

type WaitStart = Pick<Wait, "startedAt" | "drawn">;

/** The screen's last wait, so the view that takes over continues it. */
export const WaitContext = createContext<RefObject<Wait | null> | null>(null);

/** A wait that follows another at once is the same wait; one for another chat, or after content showed, is new. */
export function nextWaitStart(
	last: Wait | null,
	openedAt: number | null,
	now: number,
): WaitStart {
	const fresh = { startedAt: now, drawn: false };
	if (!last || (openedAt !== null && last.startedAt < openedAt)) return fresh;
	const handedOver = last.leftAt === null || now - last.leftAt <= HAND_OVER_MS;
	return handedOver ? { startedAt: last.startedAt, drawn: last.drawn } : fresh;
}

/** `drawn` says an earlier view of this wait already showed its loader. */
export function useWaitStart(): WaitStart & { markDrawn: () => void } {
	const wait = useContext(WaitContext);
	const openedAt = useContext(LoadClockContext);
	const [start] = useState(() =>
		nextWaitStart(wait?.current ?? null, openedAt, Date.now()),
	);
	useEffect(() => {
		if (!wait) return;
		wait.current = { ...start, leftAt: null };
		return () => {
			if (wait.current) wait.current = { ...wait.current, leftAt: Date.now() };
		};
	}, [wait, start]);
	const markDrawn = useCallback(() => {
		if (wait?.current) wait.current = { ...wait.current, drawn: true };
	}, [wait]);
	return { ...start, markDrawn };
}
