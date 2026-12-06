import { Redis } from "@upstash/redis";
import { waitUntil } from "@vercel/functions";
import { env } from "../../env";
import { type ApiTiming, createApiTimingRecorder } from "./recorder";

const REDIS_TIMEOUT_MS = 3_000;

const recorder =
	env.NODE_ENV !== "test" && env.KV_REST_API_URL && env.KV_REST_API_TOKEN
		? createApiTimingRecorder({
				store: new Redis({
					url: env.KV_REST_API_URL,
					token: env.KV_REST_API_TOKEN,
					retry: false,
					signal: () => AbortSignal.timeout(REDIS_TIMEOUT_MS),
				}),
				now: Date.now,
				defer: waitUntil,
				onError: (error) =>
					console.error("[api-timings] could not record:", error),
			})
		: null;

export function recordApiTiming(timing: ApiTiming): void {
	recorder?.record(timing);
}
