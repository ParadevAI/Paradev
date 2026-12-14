import { useEffect, useState } from "react";

export function delayLeft(since: number, now: number, delayMs: number): number {
	return Math.max(0, since + delayMs - now);
}

/** `since` counts the delay from an earlier start, so a remounted view does not wait again. */
export function useDelayElapsed(
	active: boolean,
	delayMs: number,
	since?: number | null,
): boolean {
	const [activeSince, setActiveSince] = useState<number | null>(() =>
		active ? Date.now() : null,
	);
	if (active && activeSince === null) setActiveSince(Date.now());
	if (!active && activeSince !== null) setActiveSince(null);
	const start = active ? (since ?? activeSince ?? Date.now()) : null;
	const [, setTick] = useState(0);
	useEffect(() => {
		if (start === null) return;
		const left = delayLeft(start, Date.now(), delayMs);
		if (left === 0) return;
		const timer = setTimeout(() => setTick((tick) => tick + 1), left);
		return () => clearTimeout(timer);
	}, [start, delayMs]);
	return start !== null && delayLeft(start, Date.now(), delayMs) === 0;
}
