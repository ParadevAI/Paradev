import { useSyncExternalStore } from "react";

let paused = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function setMotionPaused(next: boolean) {
	paused = next;
	for (const listener of listeners) listener();
}

export function useMotionPaused() {
	return useSyncExternalStore(
		subscribe,
		() => paused,
		() => false,
	);
}
