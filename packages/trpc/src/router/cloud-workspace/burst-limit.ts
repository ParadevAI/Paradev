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
	resetAfterIdleMs: 600_000,
} as const;
const REDIS_TIMEOUT_MS = 2_000;
const RETRY_JITTER_MS = 250;
const BURST_LIMIT_KEY = "serverError.cloudWorkspace.tooManyStartsAtOnce";

/** A person waits on a wake; nobody waits on the job that makes a new box. */
export const WAKE_BURST = { waitMs: 15_000, pastWait: "refuse" } as const;
export const CREATE_BURST = { waitMs: 30_000, pastWait: "proceed" } as const;
/** A box we stopped ourselves must start again. */
export const AFTER_STOP_BURST = {
	waitMs: 15_000,
	pastWait: "proceed",
} as const;

/**
 * A token bucket that holds one minute of the rate. Answers the wait and the
 * rate: a wait of 0 takes the vCPUs, a longer wait takes none. Two held-back
 * boots less than a minute apart mean the whole rate was in use between them,
 * and the rate climbs for that time. The key's expiry is the reset.
 */
const TAKE_VCPUS = `
local start = tonumber(ARGV[1])
local climb = tonumber(ARGV[2])
local max = tonumber(ARGV[3])
local now = tonumber(ARGV[5])
local rate, vcpus, at, heldAt = start, start, now, 0
local bucket = redis.call("HMGET", KEYS[1], "vcpus", "at", "rate", "heldAt")
if bucket[1] then
	at = math.max(now, tonumber(bucket[2]))
	rate = tonumber(bucket[3])
	heldAt = tonumber(bucket[4])
	local refill = (at - tonumber(bucket[2])) * rate / 60000
	vcpus = math.min(rate, tonumber(bucket[1]) + refill)
end
local cost = math.min(tonumber(ARGV[6]), rate)
local wait = 0
if vcpus < cost then
	if at - heldAt <= 60000 then
		rate = math.min(max, rate + climb * (at - heldAt) / 60000)
	end
	heldAt = at
	wait = math.ceil((cost - vcpus) * 60000 / rate)
else
	vcpus = vcpus - cost
end
redis.call(
	"HSET", KEYS[1],
	"vcpus", tostring(vcpus),
	"at", string.format("%.0f", at),
	"rate", tostring(rate),
	"heldAt", string.format("%.0f", heldAt)
)
redis.call("PEXPIRE", KEYS[1], ARGV[4])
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
					BURST_RATE.resetAfterIdleMs,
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
 * Holds a boot until its organization has the vCPUs for it, and answers
 * whether it held it. A limiter that cannot answer lets the boot through: it
 * must never be why a box stays down.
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
): Promise<boolean> {
	if (!take) return false;
	let heldMs = 0;
	for (;;) {
		const taken = await take(scope.organizationId, vcpus, clock.now()).catch(
			(error) => {
				Sentry.captureException(error, { tags: controlTags(scope) });
				return null;
			},
		);
		const fitsInMs = taken?.fitsInMs ?? 0;
		const fields = {
			ms: Math.round(heldMs),
			"box.vcpus": vcpus,
			...(taken ? { "pace.vcpus_per_minute": taken.vcpusPerMinute } : {}),
		};
		if (!(fitsInMs > 0)) {
			if (heldMs > 0) logControl("boot.paced", scope, fields);
			return heldMs > 0;
		}
		const sleepMs = fitsInMs + Math.random() * RETRY_JITTER_MS;
		if (heldMs + sleepMs <= waitMs) {
			await clock.sleep(sleepMs);
			heldMs += sleepMs;
			continue;
		}
		if (pastWait === "refuse") {
			logControl(
				"boot.refused",
				scope,
				{ refusal: "burstLimit", ...fields },
				"warn",
			);
			throw userError({
				code: "TOO_MANY_REQUESTS",
				message:
					"Too many cloud workspaces are starting at once. Try again in a few seconds.",
				i18nKey: BURST_LIMIT_KEY,
			});
		}
		await clock.sleep(Math.max(0, waitMs - heldMs));
		logControl(
			"boot.paced",
			scope,
			{ ...fields, ms: waitMs, "pace.overrun": true },
			"warn",
		);
		return true;
	}
}
