import { useEffect, useState } from "react";

/**
 * A warm sandbox is up in a second or two; the first ones after an image
 * rebuild pull the image and take tens of seconds. Past this, it is more
 * likely stuck than slow.
 */
export const CLOUD_START_STUCK_AFTER_SECONDS = 45;

export interface ElapsedClock {
	now: () => number;
	setTimeout: (callback: () => void, ms: number) => unknown;
	clearTimeout: (id: unknown) => void;
}

const windowClock: ElapsedClock = {
	now: () => Date.now(),
	setTimeout: (callback, ms) => window.setTimeout(callback, ms),
	clearTimeout: (id) => window.clearTimeout(id as number),
};

export function wholeSecondsSince(since: number, now: number): number {
	return Math.max(0, Math.floor((now - since) / 1000));
}

export function msUntilNextSecond(since: number, now: number): number {
	const elapsedMs = now - since;
	if (elapsedMs < 1000) return 1000 - elapsedMs;
	return 1000 - (elapsedMs % 1000);
}

export function subscribeElapsedSeconds(
	since: number,
	onChange: (seconds: number) => void,
	clock: ElapsedClock = windowClock,
): () => void {
	let shown = wholeSecondsSince(since, clock.now());
	let id: unknown;
	const schedule = () => {
		id = clock.setTimeout(tick, msUntilNextSecond(since, clock.now()));
	};
	const tick = () => {
		const seconds = wholeSecondsSince(since, clock.now());
		if (seconds !== shown) {
			shown = seconds;
			onChange(seconds);
		}
		schedule();
	};
	schedule();
	return () => clock.clearTimeout(id);
}

export function useElapsedSeconds(since: number | undefined): number {
	const [seconds, setSeconds] = useState(() =>
		since === undefined ? 0 : wholeSecondsSince(since, Date.now()),
	);
	useEffect(() => {
		if (since === undefined) {
			setSeconds(0);
			return;
		}
		setSeconds(wholeSecondsSince(since, Date.now()));
		return subscribeElapsedSeconds(since, setSeconds);
	}, [since]);
	return seconds;
}

export function useElapsedAtLeast(
	since: number | undefined,
	seconds: number,
): boolean {
	const [reached, setReached] = useState(
		() => since !== undefined && Date.now() - since >= seconds * 1000,
	);
	useEffect(() => {
		if (since === undefined) {
			setReached(false);
			return;
		}
		const remaining = since + seconds * 1000 - Date.now();
		setReached(remaining <= 0);
		if (remaining <= 0) return;
		const id = window.setTimeout(() => setReached(true), remaining);
		return () => window.clearTimeout(id);
	}, [since, seconds]);
	return reached;
}

export function formatElapsed(seconds: number): string {
	const total = Math.max(0, Math.floor(seconds));
	const minutes = Math.floor(total / 60);
	return `${minutes}:${(total % 60).toString().padStart(2, "0")}`;
}
