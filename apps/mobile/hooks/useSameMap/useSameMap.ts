import { replaceEqualDeep } from "@tanstack/react-query";
import { useRef } from "react";

/**
 * Structural sharing for a Map, which react-query cannot see into: equal
 * values keep their identity, and an equal Map is the previous one.
 */
export function keepSameMap<K, V>(
	previous: Map<K, V> | undefined,
	next: Map<K, V>,
): Map<K, V> {
	if (!previous) return next;
	let same = previous.size === next.size;
	const shared = new Map<K, V>();
	for (const [key, value] of next) {
		const kept = previous.has(key)
			? (replaceEqualDeep(previous.get(key), value) as V)
			: value;
		if (kept !== previous.get(key)) same = false;
		shared.set(key, kept);
	}
	return same ? previous : shared;
}

/** The previous Map while a re-render computes an equal one. */
export function useSameMap<K, V>(next: Map<K, V>): Map<K, V> {
	const ref = useRef<Map<K, V> | undefined>(undefined);
	const kept = keepSameMap(ref.current, next);
	ref.current = kept;
	return kept;
}
