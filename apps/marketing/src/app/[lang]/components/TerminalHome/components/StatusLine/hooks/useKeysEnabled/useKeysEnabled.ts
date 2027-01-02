import { useSyncExternalStore } from "react";

const STORAGE_KEY = "paradev-page-keys";
const listeners = new Set<() => void>();
let choiceThisVisit: boolean | undefined;

function readStorage(): boolean {
	try {
		return localStorage.getItem(STORAGE_KEY) !== "off";
	} catch {
		return true;
	}
}

function read(): boolean {
	choiceThisVisit ??= readStorage();
	return choiceThisVisit;
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function writeStorage(enabled: boolean) {
	try {
		if (enabled) localStorage.removeItem(STORAGE_KEY);
		else localStorage.setItem(STORAGE_KEY, "off");
	} catch {
		return;
	}
}

function setKeysEnabled(enabled: boolean) {
	choiceThisVisit = enabled;
	writeStorage(enabled);
	for (const listener of listeners) listener();
}

export function useKeysEnabled() {
	const enabled = useSyncExternalStore(subscribe, read, () => true);
	return [enabled, setKeysEnabled] as const;
}
