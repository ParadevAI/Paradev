const seen = new Set<string>();

/** True only the first time `key` is passed since the app started. */
export function firstThisSession(key: string): boolean {
	if (seen.has(key)) return false;
	seen.add(key);
	return true;
}
