import { Redis } from "@upstash/redis";
import { env } from "../../../env";

export const billingRedis = new Redis({
	url: env.KV_REST_API_URL,
	token: env.KV_REST_API_TOKEN,
});

/** For a cache read that has a fallback: one try, then give up at the deadline. */
export function cacheReadRedis(timeoutMs: number): Redis {
	return new Redis({
		url: env.KV_REST_API_URL,
		token: env.KV_REST_API_TOKEN,
		retry: { retries: 0 },
		signal: () => AbortSignal.timeout(timeoutMs),
	});
}
