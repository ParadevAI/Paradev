export type ProfileState = "found" | "missing" | "unknown";

interface ProfileExistenceOptions {
	lookup: (handle: string) => Promise<boolean>;
	ttlMs?: number;
	maxEntries?: number;
	now?: () => number;
}

export const PROFILE_EXISTENCE_TTL_MS = 300_000;

/** A failed lookup is "unknown" and is not cached, so the page decides. */
export function createProfileExistence({
	lookup,
	ttlMs = PROFILE_EXISTENCE_TTL_MS,
	maxEntries = 5_000,
	now = Date.now,
}: ProfileExistenceOptions): (handle: string) => Promise<ProfileState> {
	const cache = new Map<string, { found: boolean; expires: number }>();

	return async (handle) => {
		const hit = cache.get(handle);
		if (hit && hit.expires > now()) return hit.found ? "found" : "missing";

		let found: boolean;
		try {
			found = await lookup(handle);
		} catch {
			return "unknown";
		}

		cache.delete(handle);
		if (cache.size >= maxEntries) {
			const oldest = cache.keys().next().value;
			if (oldest !== undefined) cache.delete(oldest);
		}
		cache.set(handle, { found, expires: now() + ttlMs });
		return found ? "found" : "missing";
	};
}
