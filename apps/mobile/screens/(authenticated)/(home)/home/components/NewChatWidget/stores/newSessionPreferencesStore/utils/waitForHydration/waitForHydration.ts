type HydratableStore<T extends { hasHydrated: boolean }> = {
	getState: () => T;
	subscribe: (listener: (state: T) => void) => () => void;
};

/**
 * Resolves with the store state once `hasHydrated` flips true. Because the store
 * flips `hasHydrated` even when storage fails, this cannot hang.
 */
export function waitForHydration<T extends { hasHydrated: boolean }>(
	store: HydratableStore<T>,
): Promise<T> {
	const current = store.getState();
	if (current.hasHydrated) return Promise.resolve(current);
	return new Promise<T>((resolve) => {
		const unsubscribe = store.subscribe((state) => {
			if (!state.hasHydrated) return;
			unsubscribe();
			resolve(state);
		});
		const latest = store.getState();
		if (latest.hasHydrated) {
			unsubscribe();
			resolve(latest);
		}
	});
}
