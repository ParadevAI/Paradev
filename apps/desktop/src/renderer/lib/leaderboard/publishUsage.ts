import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { formatCurrency } from "@superset/i18n/format";
import type { RouterInputs, RouterOutputs } from "@superset/trpc";
import {
	daysSinceLaunch,
	MAX_BACKFILL_DAYS,
} from "@superset/trpc/leaderboard-periods";
import { publishBatches } from "@superset/trpc/leaderboard-publish-batches";
import {
	MAX_USD_PER_ROW,
	PUBLISH_PAYLOAD_VERSION,
} from "@superset/trpc/leaderboard-schema";
import { toast } from "@superset/ui/sonner";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";

export const PREVIEW_DAYS = 30;

export function launchBackfillDays(now: Date = new Date()): number {
	return Math.min(daysSinceLaunch(now), MAX_BACKFILL_DAYS);
}

type PublishInput = RouterInputs["leaderboard"]["publish"];
type PublishResult = RouterOutputs["leaderboard"]["publish"];

export type Awarded = PublishResult["awarded"];

type LeaderboardPayloadDay = PublishInput["days"][number];
type LeaderboardFactoryDay = NonNullable<PublishInput["factoryDays"]>[number];

interface LeaderboardPayload {
	days: LeaderboardPayloadDay[];
	factoryDays: LeaderboardFactoryDay[];
}

export async function buildPayload(
	hostUrl: string,
	days: number,
	signal?: AbortSignal,
): Promise<LeaderboardPayload> {
	return await getHostServiceClientByUrl(
		hostUrl,
	).usage.leaderboardPayload.query({ days }, { signal });
}

export async function publishPayload(
	machineId: string,
	payload: LeaderboardPayload,
	signal?: AbortSignal,
	membership = signal,
): Promise<PublishResult> {
	let written = 0;
	const awarded: Awarded = [];
	for (const batch of publishBatches(payload)) {
		signal?.throwIfAborted();
		// A reconnect must wait for a sent write. Canceling HTTP cannot undo a server upsert.
		const result = await apiTrpcClient.leaderboard.publish.mutate(
			{
				payloadVersion: PUBLISH_PAYLOAD_VERSION,
				hostId: machineId,
				...batch,
			},
			{ signal: membership, context: { skipBatch: true } },
		);
		signal?.throwIfAborted();
		written += result.written;
		awarded.push(...result.awarded);
	}

	if (payload.days.some((row) => row.usdEstimate > MAX_USD_PER_ROW)) {
		const limit = formatCurrency(MAX_USD_PER_ROW, "USD", {
			maximumFractionDigits: 0,
		});
		toast.warning(
			i18n._(
				msg({
					message: `The leaderboard capped some daily cost estimates at ${limit} per agent, model, and machine. All tokens were counted.`,
				}),
			),
		);
	}

	const days = new Set([
		...payload.days.map((day) => day.day),
		...payload.factoryDays.map((day) => day.day),
	]).size;

	return { written, days, awarded };
}

export async function publishUsage(
	hostUrl: string,
	machineId: string,
	days: number,
	signal?: AbortSignal,
	membership = signal,
): Promise<PublishResult> {
	return await publishPayload(
		machineId,
		await buildPayload(hostUrl, days, signal),
		signal,
		membership,
	);
}
