import type { RouterInputs, RouterOutputs } from "@superset/trpc";
import {
	daysSinceLaunch,
	MAX_BACKFILL_DAYS,
} from "@superset/trpc/leaderboard-periods";
import { publishBatches } from "@superset/trpc/leaderboard-publish-batches";
import { PUBLISH_PAYLOAD_VERSION } from "@superset/trpc/leaderboard-schema";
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
): Promise<LeaderboardPayload> {
	return await getHostServiceClientByUrl(
		hostUrl,
	).usage.leaderboardPayload.query({ days });
}

export async function publishPayload(
	machineId: string,
	payload: LeaderboardPayload,
): Promise<PublishResult> {
	let written = 0;
	const awarded: Awarded = [];
	for (const batch of publishBatches(payload)) {
		const result = await apiTrpcClient.leaderboard.publish.mutate({
			payloadVersion: PUBLISH_PAYLOAD_VERSION,
			hostId: machineId,
			...batch,
		});
		written += result.written;
		awarded.push(...result.awarded);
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
): Promise<PublishResult> {
	return await publishPayload(machineId, await buildPayload(hostUrl, days));
}
