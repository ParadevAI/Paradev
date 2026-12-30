const saves = new Set<() => void>();

/** Until the returned function runs, `saveOpenSnapshots` calls `save`. */
export function registerOpenSnapshot(save: () => void): () => void {
	saves.add(save);
	return () => {
		saves.delete(save);
	};
}

/** Caches every open chat as it is now, for an app that can be closed without leaving the chat. */
export function saveOpenSnapshots(): void {
	for (const save of saves) save();
}
