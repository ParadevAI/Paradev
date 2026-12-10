export type ProfileState = "found" | "missing" | "unknown";

interface ProfileExistenceOptions {
	listHandles: () => Promise<readonly string[]>;
	lookup: (handle: string) => Promise<boolean>;
	refreshMs?: number;
	retryMs?: number;
	lookupTtlMs?: number;
	maxLookups?: number;
	now?: () => number;
}

export const PROFILE_HANDLES_REFRESH_MS = 300_000;

/**
 * Known handles come from one list call, refreshed in the background. The
 * list is capped and lags new profiles, so a handle not in it gets one cached
 * single lookup. Anything that fails is "unknown", and the page decides.
 */
export function createProfileExistence({
	listHandles,
	lookup,
	refreshMs = PROFILE_HANDLES_REFRESH_MS,
	retryMs = 30_000,
	lookupTtlMs = PROFILE_HANDLES_REFRESH_MS,
	maxLookups = 5_000,
	now = Date.now,
}: ProfileExistenceOptions): (handle: string) => Promise<ProfileState> {
	let known: Set<string> | undefined;
	let loading: Promise<void> | undefined;
	let nextLoadAt = 0;
	const lookups = new Map<string, { found: boolean; expires: number }>();

	const load = () => {
		loading ??= listHandles()
			.then(
				(handles) => {
					known = new Set(handles.map((handle) => handle.toLowerCase()));
					nextLoadAt = now() + refreshMs;
				},
				() => {
					nextLoadAt = now() + retryMs;
				},
			)
			.finally(() => {
				loading = undefined;
			});
		return loading;
	};

	const knownHandles = async () => {
		if (known) {
			if (now() >= nextLoadAt) void load();
			return known;
		}
		if (!loading && now() < nextLoadAt) return undefined;
		await load();
		return known;
	};

	const lookupOnce = async (handle: string): Promise<ProfileState> => {
		const hit = lookups.get(handle);
		if (hit && hit.expires > now()) return hit.found ? "found" : "missing";

		let found: boolean;
		try {
			found = await lookup(handle);
		} catch {
			return "unknown";
		}

		lookups.delete(handle);
		if (lookups.size >= maxLookups) {
			const oldest = lookups.keys().next().value;
			if (oldest !== undefined) lookups.delete(oldest);
		}
		lookups.set(handle, { found, expires: now() + lookupTtlMs });
		return found ? "found" : "missing";
	};

	return async (handle) => {
		const handles = await knownHandles();
		if (!handles) return "unknown";
		if (handles.has(handle)) return "found";
		return lookupOnce(handle);
	};
}
