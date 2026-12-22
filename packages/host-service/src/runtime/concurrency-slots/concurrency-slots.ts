/** Returns a runner that lets at most `limit` calls run at once; the rest wait in order. */
export function createConcurrencySlots(limit: number) {
	let active = 0;
	const waiters: (() => void)[] = [];

	return async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
		if (active >= limit) {
			await new Promise<void>((resolve) => waiters.push(resolve));
		} else {
			active++;
		}
		try {
			return await fn();
		} finally {
			const next = waiters.shift();
			if (next) next();
			else active--;
		}
	};
}
