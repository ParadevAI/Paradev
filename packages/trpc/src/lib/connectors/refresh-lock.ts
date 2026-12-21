import { randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import { env } from "../../env";

export type ReleaseRefreshLock = () => void;

/**
 * Redis did not answer. Its SET may still land, so `release` removes that key
 * once it settles; call it when the work done without the lock is finished.
 */
export interface UnavailableRefreshLock {
	unavailable: true;
	release: ReleaseRefreshLock;
}

/** `null`: another process holds the lock. */
export type RefreshLockResult =
	| ReleaseRefreshLock
	| null
	| UnavailableRefreshLock;

export interface RefreshLock {
	acquire(connectionId: string): Promise<RefreshLockResult>;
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
 * holder that dies loses it after `ttlMs`. When Redis is down or slow this
 * answers unavailable and the caller decides whether to refresh unlocked.
 */
export function redisRefreshLock(
	redis: Pick<Redis, "set" | "eval">,
	timing: LockTiming = DEFAULT_TIMING,
): RefreshLock {
	return {
		async acquire(connectionId) {
			const key = `connectors:refresh:${connectionId}`;
			const owner = randomUUID();
			const setting = redis.set(key, owner, { nx: true, px: timing.ttlMs });
			try {
				const taken = await withTimeout(setting, timing.callTimeoutMs);
				if (taken !== "OK") return null;
			} catch (error) {
				const detail = error instanceof Error ? error.message : String(error);
				console.warn("[connectors] refresh lock unavailable", {
					connectionId,
					error: detail,
				});
				const releaseIfOwned = () =>
					redis.eval(RELEASE_IF_OWNED, [key], [owner]).catch(() => {});
				return {
					unavailable: true,
					release: () => {
						setting.then(releaseIfOwned, releaseIfOwned);
					},
				};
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
