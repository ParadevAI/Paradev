import { randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import { env } from "../../env";

export type ReleaseRefreshLock = () => Promise<void>;

export interface RefreshLock {
	acquire(connectionId: string): Promise<ReleaseRefreshLock | null>;
}

// Longer than one token-endpoint call and its reconcile check can take.
const LOCK_TTL_MS = 30_000;
const RELEASE_IF_OWNED = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

const released: ReleaseRefreshLock = async () => {};

export const processLocalRefreshLock: RefreshLock = {
	acquire: async () => released,
};

export function redisRefreshLock(
	redis: Pick<Redis, "set" | "eval">,
): RefreshLock {
	return {
		async acquire(connectionId) {
			const key = `connectors:refresh:${connectionId}`;
			const owner = randomUUID();
			try {
				const taken = await redis.set(key, owner, {
					nx: true,
					px: LOCK_TTL_MS,
				});
				if (taken !== "OK") return null;
			} catch (error) {
				console.warn("[connectors] refresh lock unavailable", {
					connectionId,
					error: error instanceof Error ? error.message : String(error),
				});
				return released;
			}
			return async () => {
				await redis.eval(RELEASE_IF_OWNED, [key], [owner]).catch(() => {});
			};
		},
	};
}

export const refreshLock: RefreshLock =
	env.KV_REST_API_URL && env.KV_REST_API_TOKEN
		? redisRefreshLock(
				new Redis({
					url: env.KV_REST_API_URL,
					token: env.KV_REST_API_TOKEN,
					retry: { retries: 0 },
				}),
			)
		: processLocalRefreshLock;
