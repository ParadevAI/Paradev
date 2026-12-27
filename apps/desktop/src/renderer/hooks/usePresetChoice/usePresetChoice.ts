import { useCallback, useEffect, useState } from "react";

function readStoredMap(storageKey: string): Record<string, string> {
	if (typeof window === "undefined") return {};
	try {
		const parsed = JSON.parse(window.localStorage.getItem(storageKey) ?? "{}");
		if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
			return {};
		return Object.fromEntries(
			Object.entries(parsed).filter(
				(entry): entry is [string, string] => typeof entry[1] === "string",
			),
		);
	} catch {
		return {};
	}
}

export function readPresetChoice(storageKey: string, presetId: string | null) {
	return presetId ? (readStoredMap(storageKey)[presetId] ?? null) : null;
}

/** The last value picked for an agent preset, kept in a localStorage map keyed by presetId. */
export function usePresetChoice(storageKey: string, presetId: string | null) {
	const [value, setValueState] = useState(() =>
		readPresetChoice(storageKey, presetId),
	);

	useEffect(() => {
		setValueState(readPresetChoice(storageKey, presetId));
	}, [storageKey, presetId]);

	const setValue = useCallback(
		(next: string | null) => {
			setValueState(next);
			if (typeof window === "undefined" || !presetId) return;
			const map = readStoredMap(storageKey);
			if (next) map[presetId] = next;
			else delete map[presetId];
			try {
				window.localStorage.setItem(storageKey, JSON.stringify(map));
			} catch {}
		},
		[storageKey, presetId],
	);

	return [value, setValue] as const;
}
