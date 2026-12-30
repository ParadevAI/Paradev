import { useEffect, useRef } from "react";

/**
 * Calls `refresh` when `refreshKey` changes, at most once every `intervalMs`
 * and never while an earlier call still runs. Zero asks for nothing.
 */
export function useThrottledRefresh(
	refreshKey: number,
	refresh: () => Promise<unknown>,
	intervalMs: number,
): void {
	const lastRefreshAt = useRef(0);
	const inFlight = useRef<Promise<void> | null>(null);
	useEffect(() => {
		if (refreshKey === 0) return;
		let dropped = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const run = () => {
			lastRefreshAt.current = Date.now();
			const settle = () => {
				inFlight.current = null;
			};
			inFlight.current = refresh().then(settle, settle);
		};
		const schedule = () => {
			if (dropped) return;
			const wait = Math.max(0, lastRefreshAt.current + intervalMs - Date.now());
			timer = setTimeout(run, wait);
		};
		if (inFlight.current) void inFlight.current.then(schedule);
		else schedule();
		return () => {
			dropped = true;
			clearTimeout(timer);
		};
	}, [refreshKey, refresh, intervalMs]);
}
