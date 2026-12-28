import * as Sentry from "@sentry/core";
import { TRPCError } from "@trpc/server";
import { Redis } from "@upstash/redis";
import { env } from "../../env";
import { userError } from "../../i18n-error";
import {
	type ControlScope,
	controlTags,
	logControl,
} from "../../lib/control-log";
import { systemClock } from "../../lib/sandbox";

/**
 * The provider's limit for the whole team starts at 450 vCPUs a minute, climbs
 * 1,000 for each minute of load and stops at 5,000. One organization gets two
 * thirds of the start and half of the climb, so the others keep the rest.
 */
export const BURST_RATE = {
	startVcpusPerMinute: 300,
	climbVcpusPerMinute: 500,
	maxVcpusPerMinute: 2_500,
	holdMs: 600_000,
} as const;
const REDIS_TIMEOUT_MS = 2_000;
const RETRY_JITTER_MS = 250;
const BURST_LIMIT_KEY = "serverError.cloudWorkspace.tooManyStartsAtOnce";

/** A person waits on a wake; nobody waits on the job that makes a new box. */
export const WAKE_BURST = { waitMs: 15_000, pastWait: "refuse" } as const;
export const CREATE_BURST = { waitMs: 30_000, pastWait: "proceed" } as const;

/**
 * Answers the wait and the rate. A wait of 0 takes the vCPUs; a longer wait
 * takes none. The rate climbs for the time the bucket is under a tenth of it,
 * which only use at the full rate can cause. "spare" is the bucket the start
 * rate would have: while it runs dry, the higher rate is in use and stays.
 */
const TAKE_VCPUS = `
local start = tonumber(ARGV[1])
local climb = tonumber(ARGV[2])
local max = tonumber(ARGV[3])
local hold = tonumber(ARGV[4])
local now = tonumber(ARGV[5])
local rate, vcpus, spare, at, neededAt = start, start, start, now, 0
local bucket =
	redis.call("HMGET", KEYS[1], "vcpus", "at", "rate", "neededAt", "spare")
if bucket[1] then
	local level = tonumber(bucket[1])
	local last = tonumber(bucket[2])
	local before = tonumber(bucket[3])
	neededAt = tonumber(bucket[4])
	at = math.max(now, last)
	local elapsed = at - last
	local untilNotLow = math.max(0, before / 10 - level) * 60000 / before
	local low = math.min(elapsed, untilNotLow)
	if low > 0 then
		neededAt = last + low
	end
	rate = math.min(max, before + climb * low / 60000)
	local refill = low * (before + rate) / 2 + (elapsed - low) * rate
	if at - neededAt >= hold then
		rate = start
	end
	vcpus = math.min(rate, level + refill / 60000)
	spare = math.min(start, tonumber(bucket[5]) + elapsed * start / 60000)
end
local cost = math.min(tonumber(ARGV[6]), rate)
local wait = 0
if vcpus < cost then
	wait = math.ceil((cost - vcpus) * 60000 / rate)
else
	if spare < cost then
		neededAt = at
	end
	vcpus = vcpus - cost
	spare = math.max(0, spare - cost)
end
redis.call(
	"HSET", KEYS[1],
	"vcpus", tostring(vcpus),
	"at", string.format("%.0f", at),
	"rate", tostring(rate),
	"neededAt", string.format("%.0f", neededAt),
	"spare", tostring(spare)
)
redis.call("PEXPIRE", KEYS[1], hold + 60000)
return { wait, math.floor(rate) }
`;

type Taken = { fitsInMs: number; vcpusPerMinute: number };
type TakeVcpus = (
	organizationId: string,
	vcpus: number,
	now: number,
) => Promise<Taken>;

const redis =
	env.KV_REST_API_URL && env.KV_REST_API_TOKEN
		? new Redis({
				url: env.KV_REST_API_URL,
				token: env.KV_REST_API_TOKEN,
				// A second send of the script would take the vCPUs twice.
				retry: { retries: 0 },
				signal: () => AbortSignal.timeout(REDIS_TIMEOUT_MS),
			})
		: null;

const takeFromRedis: TakeVcpus | null = redis
	? async (organizationId, vcpus, now) => {
			const [fitsInMs, vcpusPerMinute] = await redis.eval<
				(string | number)[],
				[number, number]
			>(
				TAKE_VCPUS,
				[`cloud-workspace:burst:${organizationId}`],
				[
					BURST_RATE.startVcpusPerMinute,
					BURST_RATE.climbVcpusPerMinute,
					BURST_RATE.maxVcpusPerMinute,
					BURST_RATE.holdMs,
					now,
					vcpus,
				],
			);
			return { fitsInMs, vcpusPerMinute };
		}
	: null;

export function isBurstRefusal(error: unknown): boolean {
	return (
		error instanceof TRPCError &&
		(error.cause as { i18nKey?: unknown } | undefined)?.i18nKey ===
			BURST_LIMIT_KEY
	);
}

/**
 * Holds a boot until its organization has the vCPUs for it. A limiter that
 * cannot answer lets the boot through: it must never be why a box stays down.
 */
export async function admitBurst(
	scope: ControlScope,
	vcpus: number,
	{
		waitMs,
		pastWait,
		take = takeFromRedis,
		clock = systemClock,
	}: {
		waitMs: number;
		pastWait: "refuse" | "proceed";
		take?: TakeVcpus | null;
		clock?: typeof systemClock;
	},
): Promise<void> {
	if (!take) return;
	const startedAt = clock.now();
	for (;;) {
		const taken = await take(scope.organizationId, vcpus, clock.now()).catch(
			(error) => {
				Sentry.captureException(error, { tags: controlTags(scope) });
				return null;
			},
		);
		const fitsInMs = taken?.fitsInMs ?? 0;
		const waited = clock.now() - startedAt;
		const fields = {
			"box.vcpus": vcpus,
			...(taken ? { "pace.vcpus_per_minute": taken.vcpusPerMinute } : {}),
		};
		if (!(fitsInMs > 0)) {
			if (waited > 0)
				logControl("boot.paced", scope, { ms: waited, ...fields });
			return;
		}
		const sleepMs = fitsInMs + Math.random() * RETRY_JITTER_MS;
		if (waited + sleepMs <= waitMs) {
			await clock.sleep(sleepMs);
			continue;
		}
		if (pastWait === "refuse") {
			logControl(
				"boot.refused",
				scope,
				{ refusal: "burstLimit", ms: waited, ...fields },
				"warn",
			);
			throw userError({
				code: "TOO_MANY_REQUESTS",
				message:
					"Too many cloud workspaces are starting at once. Try again in a few seconds.",
				i18nKey: BURST_LIMIT_KEY,
			});
		}
		await clock.sleep(Math.max(0, waitMs - waited));
		logControl(
			"boot.paced",
			scope,
			{ ms: waitMs, ...fields, "pace.overrun": true },
			"warn",
		);
		return;
	}
}
