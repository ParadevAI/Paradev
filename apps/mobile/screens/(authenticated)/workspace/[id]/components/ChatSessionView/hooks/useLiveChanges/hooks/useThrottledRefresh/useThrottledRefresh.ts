import { useEffect, useRef } from "react";

/** Calls `refresh` when `refreshKey` changes, at most once every `intervalMs`. Zero asks for nothing. */
export function useThrottledRefresh(
	refreshKey: number,
	refresh: () => Promise<unknown>,
	intervalMs: number,
): void {
	const lastRefreshAt = useRef(0);
	useEffect(() => {
		if (refreshKey === 0) return;
		const wait = Math.max(0, lastRefreshAt.current + intervalMs - Date.now());
		const timer = setTimeout(() => {
			lastRefreshAt.current = Date.now();
			void refresh();
		}, wait);
		return () => clearTimeout(timer);
	}, [refreshKey, refresh, intervalMs]);
}
