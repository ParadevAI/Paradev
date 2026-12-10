import { createHash } from "node:crypto";
import {
	daysSinceLaunch,
	MAX_BACKFILL_DAYS,
} from "@superset/trpc/leaderboard-periods";
import { publishBatches } from "@superset/trpc/leaderboard-publish-batches";
import type { LeaderboardPayload } from "../../trpc/router/usage/history/leaderboard-days";

export const PUBLISH_INTERVAL_MS = 15 * 60 * 1000;
const FIRST_PUBLISH_DELAY_MS = 2 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_WINDOW_DAYS = 2;
const MAX_WINDOW_DAYS = 30;

interface Participation {
	participating: boolean;
	optedInAt: Date | null;
}

interface Batch {
	days: LeaderboardPayload["days"];
	factoryDays: LeaderboardPayload["factoryDays"];
}

export function publishWindowDays(
	lastPublishedAt: number | null,
	now: number,
): number {
	if (lastPublishedAt === null) {
		return Math.min(daysSinceLaunch(new Date(now)), MAX_BACKFILL_DAYS);
	}
	const elapsedDays = Math.ceil(Math.max(0, now - lastPublishedAt) / DAY_MS);
	return Math.min(MAX_WINDOW_DAYS, Math.max(MIN_WINDOW_DAYS, elapsedDays + 1));
}

export function startLeaderboardPublisher(args: {
	participation: () => Promise<Participation>;
	buildPayload: (days: number) => Promise<LeaderboardPayload>;
	publish: (batch: Batch) => Promise<unknown>;
	now?: () => number;
	intervalMs?: number;
	firstDelayMs?: number;
}): () => void {
	const now = args.now ?? Date.now;
	let lastPublishedAt: number | null = null;
	let lastHash: string | null = null;
	let optedInAt: number | null = null;
	let running = false;

	const tick = async () => {
		if (running) return;
		running = true;
		try {
			const participation = await args.participation();
			const joinedAt = participation.optedInAt?.getTime() ?? null;
			if (!participation.participating || joinedAt !== optedInAt) {
				lastPublishedAt = null;
				lastHash = null;
				optedInAt = joinedAt;
			}
			if (!participation.participating) return;
			const startedAt = now();
			const payload = await args.buildPayload(
				publishWindowDays(lastPublishedAt, startedAt),
			);
			const hash = createHash("sha256")
				.update(JSON.stringify([payload.days, payload.factoryDays]))
				.digest("hex");
			if (hash !== lastHash) {
				for (const batch of publishBatches(payload)) {
					await args.publish(batch);
				}
			}
			lastHash = hash;
			lastPublishedAt = startedAt;
		} catch (error) {
			console.warn(
				"[leaderboard-publisher] publish failed, will retry:",
				error instanceof Error ? error.message : error,
			);
		} finally {
			running = false;
		}
	};

	const first = setTimeout(
		() => void tick(),
		args.firstDelayMs ?? FIRST_PUBLISH_DELAY_MS,
	);
	const interval = setInterval(
		() => void tick(),
		args.intervalMs ?? PUBLISH_INTERVAL_MS,
	);
	first.unref?.();
	interval.unref?.();
	return () => {
		clearTimeout(first);
		clearInterval(interval);
	};
}
