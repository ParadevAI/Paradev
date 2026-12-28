import { setTimeout as delay } from "node:timers/promises";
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
 * The provider lets the whole team allocate 450 vCPUs a minute from idle and
 * more under load. One organization gets the idle rate, so the others keep
 * what the load adds.
 */
export const BURST_VCPUS_PER_MINUTE = 450;
const REDIS_TIMEOUT_MS = 2_000;
const RETRY_JITTER_MS = 250;
const BURST_LIMIT_KEY = "serverError.cloudWorkspace.tooManyStartsAtOnce";

/** A person waits on a wake; nobody waits on the job that makes a new box. */
export const WAKE_BURST = { waitMs: 15_000, pastWait: "refuse" } as const;
export const CREATE_BURST = { waitMs: 30_000, pastWait: "proceed" } as const;

/** Answers 0 and takes the vCPUs, or the milliseconds until they fit and takes none. */
const TAKE_VCPUS = `
local capacity = tonumber(ARGV[1])
local now = tonumber(ARGV[2])
local cost = math.min(tonumber(ARGV[3]), capacity)
local bucket = redis.call("HMGET", KEYS[1], "vcpus", "at")
local vcpus = capacity
if bucket[1] then
	local refilled = math.max(0, now - tonumber(bucket[2])) * capacity / 60000
	vcpus = math.min(capacity, tonumber(bucket[1]) + refilled)
end
if vcpus < cost then
	return math.ceil((cost - vcpus) * 60000 / capacity)
end
redis.call("HSET", KEYS[1], "vcpus", tostring(vcpus - cost), "at", ARGV[2])
redis.call("PEXPIRE", KEYS[1], 60000)
return 0
`;

type TakeVcpus = (
	organizationId: string,
	vcpus: number,
	now: number,
) => Promise<number>;

const redis =
	env.KV_REST_API_URL && env.KV_REST_API_TOKEN
		? new Redis({ url: env.KV_REST_API_URL, token: env.KV_REST_API_TOKEN })
		: null;

const takeFromRedis: TakeVcpus | null = redis
	? async (organizationId, vcpus, now) =>
			Number(
				await Promise.race([
					redis.eval(
						TAKE_VCPUS,
						[`cloud-workspace:burst:${organizationId}`],
						[BURST_VCPUS_PER_MINUTE, now, vcpus],
					),
					delay(REDIS_TIMEOUT_MS, 0, { ref: false }),
				]),
			)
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
		const fitsInMs = await take(scope.organizationId, vcpus, clock.now()).catch(
			(error) => {
				Sentry.captureException(error, { tags: controlTags(scope) });
				return 0;
			},
		);
		const waited = clock.now() - startedAt;
		if (!(fitsInMs > 0)) {
			if (waited > 0) {
				logControl("boot.paced", scope, { ms: waited, "box.vcpus": vcpus });
			}
			return;
		}
		if (waited + fitsInMs <= waitMs) {
			await clock.sleep(fitsInMs + Math.random() * RETRY_JITTER_MS);
			continue;
		}
		if (pastWait === "refuse") {
			logControl(
				"boot.refused",
				scope,
				{ refusal: "burstLimit", ms: waited, "box.vcpus": vcpus },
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
			{ ms: waitMs, "box.vcpus": vcpus, "pace.overrun": true },
			"warn",
		);
		return;
	}
}
