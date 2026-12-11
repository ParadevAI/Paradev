export interface ClockDeps {
	now: () => number;
	setInterval: (run: () => void, ms: number) => unknown;
	clearInterval: (id: unknown) => void;
	isAppActive: () => boolean;
	onAppActiveChange: (listener: (active: boolean) => void) => () => void;
}

export interface Clock {
	getSnapshot: () => number;
	subscribe: (listener: () => void) => () => void;
}

/**
 * One timer for every subscriber. It runs only while something subscribes and
 * the app is in the foreground, and it moves on at once when either begins.
 */
export function createClock(intervalMs: number, deps: ClockDeps): Clock {
	const listeners = new Set<() => void>();
	let current = deps.now();
	let timer: unknown = null;
	let stopAppState: (() => void) | null = null;

	const tick = () => {
		current = deps.now();
		for (const listener of [...listeners]) listener();
	};
	const stop = () => {
		if (timer === null) return;
		deps.clearInterval(timer);
		timer = null;
	};
	const start = () => {
		tick();
		if (timer === null) timer = deps.setInterval(tick, intervalMs);
	};

	return {
		getSnapshot: () => {
			if (timer === null && deps.now() - current >= intervalMs) {
				current = deps.now();
			}
			return current;
		},
		subscribe(listener) {
			listeners.add(listener);
			stopAppState ??= deps.onAppActiveChange((active) => {
				if (active) start();
				else stop();
			});
			if (deps.isAppActive()) start();
			return () => {
				listeners.delete(listener);
				if (listeners.size > 0) return;
				stop();
				stopAppState?.();
				stopAppState = null;
			};
		},
	};
}
