import { type RefObject, useEffect, useRef, useState } from "react";

const TICK_MS = 1000;

interface TrackClock<T extends HTMLElement> {
	containerRef: RefObject<T | null>;
	tick: number;
	isRunning: boolean;
	isPaused: boolean;
	togglePaused: () => void;
}

export function useTrackClock<T extends HTMLElement>(
	loopTicks: number,
): TrackClock<T> {
	const containerRef = useRef<T>(null);
	const [tick, setTick] = useState(0);
	const [isOnScreen, setIsOnScreen] = useState(false);
	const [isPaused, setIsPaused] = useState(false);
	const isRunning = isOnScreen && !isPaused;

	useEffect(() => {
		const container = containerRef.current;
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
		if (!container || reducedMotion.matches) return;

		const observer = new IntersectionObserver(([entry]) =>
			setIsOnScreen(entry?.isIntersecting ?? false),
		);
		observer.observe(container);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		if (!isRunning) return;
		const timer = window.setInterval(
			() => setTick((current) => (current + 1) % loopTicks),
			TICK_MS,
		);
		return () => window.clearInterval(timer);
	}, [isRunning, loopTicks]);

	return {
		containerRef,
		tick,
		isRunning,
		isPaused,
		togglePaused: () => setIsPaused((current) => !current),
	};
}
