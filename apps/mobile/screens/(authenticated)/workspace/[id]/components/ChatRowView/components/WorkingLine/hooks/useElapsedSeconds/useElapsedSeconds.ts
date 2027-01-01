import { useEffect, useState } from "react";

const TICK_MS = 1000;

/** Whole seconds since `startedAtMs`, counting only while `ticking`. */
export function useElapsedSeconds(
	startedAtMs: number,
	ticking: boolean,
): number {
	const [nowMs, setNowMs] = useState(Date.now);

	useEffect(() => {
		if (!ticking) return;
		setNowMs(Date.now());
		const timer = setInterval(() => setNowMs(Date.now()), TICK_MS);
		return () => clearInterval(timer);
	}, [ticking]);

	return Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
}
