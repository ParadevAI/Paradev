import { useSyncExternalStore } from "react";

interface Ticker {
	now: number;
	listeners: Set<() => void>;
	timer: ReturnType<typeof setInterval> | null;
	subscribe: (listener: () => void) => () => void;
	read: () => number;
}

const tickers = new Map<number, Ticker>();

function getTicker(intervalMs: number): Ticker {
	const existing = tickers.get(intervalMs);
	if (existing) return existing;
	const ticker: Ticker = {
		now: Date.now(),
		listeners: new Set(),
		timer: null,
		subscribe: (listener) => {
			ticker.listeners.add(listener);
			if (!ticker.timer) {
				ticker.timer = setInterval(() => {
					ticker.now = Date.now();
					for (const notify of ticker.listeners) notify();
				}, intervalMs);
			}
			return () => {
				ticker.listeners.delete(listener);
				if (ticker.listeners.size === 0 && ticker.timer) {
					clearInterval(ticker.timer);
					ticker.timer = null;
				}
			};
		},
		read: () => {
			// Idle, the clock went stale; a new first subscriber must not see it.
			if (!ticker.timer && Date.now() - ticker.now >= intervalMs) {
				ticker.now = Date.now();
			}
			return ticker.now;
		},
	};
	tickers.set(intervalMs, ticker);
	return ticker;
}

/**
 * Epoch ms that re-renders on a cadence, from one timer shared by every
 * component that asks for the same interval. `useNow` runs a timer per
 * component, which a long list should not.
 */
export function useSharedNow(intervalMs: number): number {
	const ticker = getTicker(intervalMs);
	return useSyncExternalStore(ticker.subscribe, ticker.read);
}
