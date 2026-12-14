import { randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import { env } from "../../env";

export type ReleaseRefreshLock = () => void;

export interface RefreshLock {
	acquire(connectionId: string): Promise<ReleaseRefreshLock | null>;
}

interface LockTiming {
	ttlMs: number;
	renewEveryMs: number;
	callTimeoutMs: number;
}

const DEFAULT_TIMING: LockTiming = {
	ttlMs: 30_000,
	renewEveryMs: 10_000,
	callTimeoutMs: 2_000,
};
const RELEASE_IF_OWNED = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;
const RENEW_IF_OWNED = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) end return 0`;

const released: ReleaseRefreshLock = () => {};

export const processLocalRefreshLock: RefreshLock = {
	acquire: async () => released,
};

function withTimeout<T>(call: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`redis call took over ${ms} ms`)),
			ms,
		);
	});
	return Promise.race([call, timeout]).finally(() => clearTimeout(timer));
}

/**
 * The holder renews the lock while it works, so a slow refresh keeps it; a
 * holder that dies loses it after `ttlMs`. When Redis is down or slow the
 * refresh runs unlocked and relies on the compare-and-swap in `store`.
 */
export function redisRefreshLock(
	redis: Pick<Redis, "set" | "eval">,
	timing: LockTiming = DEFAULT_TIMING,
): RefreshLock {
	return {
		async acquire(connectionId) {
			const key = `connectors:refresh:${connectionId}`;
			const owner = randomUUID();
			try {
				const taken = await withTimeout(
					redis.set(key, owner, { nx: true, px: timing.ttlMs }),
					timing.callTimeoutMs,
				);
				if (taken !== "OK") return null;
			} catch (error) {
				console.warn("[connectors] refresh lock unavailable", {
					connectionId,
					error: error instanceof Error ? error.message : String(error),
				});
				return released;
			}
			const renewal = setInterval(() => {
				redis
					.eval(RENEW_IF_OWNED, [key], [owner, String(timing.ttlMs)])
					.catch(() => {});
			}, timing.renewEveryMs);
			return () => {
				clearInterval(renewal);
				redis.eval(RELEASE_IF_OWNED, [key], [owner]).catch(() => {});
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
