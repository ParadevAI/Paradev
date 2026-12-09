import { mintUserJwt } from "@superset/auth/server";
import { buildHostRoutingKey } from "@superset/shared/host-routing";
import { env } from "../../env";
import { fetchRelayPresence } from "../../lib/relay-presence";

export const PRESENCE_CACHE_TTL_MS = 5_000;
const PRESENCE_CACHE_MAX_ENTRIES = 10_000;

interface PresenceDeps {
	mint: typeof mintUserJwt;
	fetchPresence: (
		token: string,
		hostIds: string[],
	) => ReturnType<typeof fetchRelayPresence>;
	now: () => number;
	cache: Map<string, { online: boolean; expiresAt: number }>;
}

export const presenceDeps: PresenceDeps = {
	mint: mintUserJwt,
	fetchPresence: (token, hostIds) =>
		fetchRelayPresence(env.RELAY_URL, token, hostIds),
	now: Date.now,
	cache: new Map(),
};

function prune(cache: PresenceDeps["cache"], now: number) {
	if (cache.size < PRESENCE_CACHE_MAX_ENTRIES) return;
	for (const [key, entry] of cache) {
		if (entry.expiresAt <= now) cache.delete(key);
	}
	if (cache.size >= PRESENCE_CACHE_MAX_ENTRIES) cache.clear();
}

/**
 * Whether each of the caller's hosts is online, keyed by machine id. The
 * caller's own token is never sent: with it, the relay asks this API again
 * for each host whose access it has not cached. Callers must pass only hosts
 * the user may see: the cache is shared between users.
 */
export async function readHostPresence(
	args: { userId: string; organizationId: string; machineIds: string[] },
	deps: PresenceDeps = presenceDeps,
): Promise<Map<string, boolean>> {
	const keyOf = (id: string) => buildHostRoutingKey(args.organizationId, id);
	const now = deps.now();
	const online = new Map<string, boolean>();
	const missing: string[] = [];
	for (const id of args.machineIds) {
		const cached = deps.cache.get(keyOf(id));
		if (cached && cached.expiresAt > now) online.set(id, cached.online);
		else missing.push(id);
	}
	if (missing.length === 0) return online;

	const token = await deps.mint({
		userId: args.userId,
		organizationIds: [args.organizationId],
		scope: "automation-presence",
		ttlSeconds: 60,
	});
	const presence = await deps.fetchPresence(token, missing.map(keyOf));
	if (presence) prune(deps.cache, now);
	for (const id of missing) {
		const isOnline = presence?.[keyOf(id)]?.online ?? false;
		online.set(id, isOnline);
		if (presence) {
			deps.cache.set(keyOf(id), {
				online: isOnline,
				expiresAt: now + PRESENCE_CACHE_TTL_MS,
			});
		}
	}
	return online;
}
