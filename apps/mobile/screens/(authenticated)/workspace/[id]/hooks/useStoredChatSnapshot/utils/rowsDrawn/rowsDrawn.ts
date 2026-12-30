const LONGEST_WAIT_MS = 1_000;

/**
 * Resolves once the rows a cache write just handed to the screen are drawn.
 * React Query tells the screen in a timeout of its own, so this queues behind it.
 */
export function rowsDrawn(): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(() => {
			if (typeof requestIdleCallback !== "function") return resolve();
			requestIdleCallback(() => resolve(), { timeout: LONGEST_WAIT_MS });
		}, 0);
	});
}
