import { useSyncExternalStore } from "react";

const MESSAGE_MS = 2200;

let message: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function publish(next: string | null) {
	message = next;
	for (const listener of listeners) listener();
}

export function showStatusMessage(text: string) {
	clearTimeout(timer);
	publish(text);
	timer = setTimeout(() => publish(null), MESSAGE_MS);
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function useStatusMessage(): string | null {
	return useSyncExternalStore(
		subscribe,
		() => message,
		() => null,
	);
}
