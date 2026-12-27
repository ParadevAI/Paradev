import { createHash } from "node:crypto";
import {
	daysSinceLaunch,
	MAX_BACKFILL_DAYS,
} from "@superset/trpc/leaderboard-periods";
import { publishBatches } from "@superset/trpc/leaderboard-publish-batches";
import type { LeaderboardPayload } from "../../trpc/router/usage/history/leaderboard-days";
import type { PublisherStateStore } from "./publisher-state";

export const PUBLISH_INTERVAL_MS = 15 * 60 * 1000;
const FIRST_PUBLISH_DELAY_MS = 2 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_WINDOW_DAYS = 2;
const MAX_WINDOW_DAYS = 30;
const MAX_BACKOFF_MS = 4 * 60 * 60 * 1000;
const REFUSAL_CODES = new Set(["BAD_REQUEST", "PRECONDITION_FAILED"]);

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

export function retryDelayMs(failures: number, intervalMs: number): number {
	return Math.min(MAX_BACKOFF_MS, intervalMs * 2 ** Math.max(0, failures - 1));
}

function isRefusal(error: unknown): boolean {
	const code = (error as { data?: { code?: unknown } } | null)?.data?.code;
	return typeof code === "string" && REFUSAL_CODES.has(code);
}

export function startLeaderboardPublisher(args: {
	participation: () => Promise<Participation>;
	buildPayload: (days: number) => Promise<LeaderboardPayload>;
	publish: (batch: Batch) => Promise<unknown>;
	now?: () => number;
	intervalMs?: number;
	firstDelayMs?: number;
	state?: PublisherStateStore;
}): () => void {
	const now = args.now ?? Date.now;
	const intervalMs = args.intervalMs ?? PUBLISH_INTERVAL_MS;
	let lastPublishedAt: number | null = null;
	let lastHash: string | null = null;
	let optedInAt: number | null = null;
	let failures = 0;
	let retryAt = 0;
	let refused = false;
	let running = false;
	let loaded = !args.state;

	const save = () =>
		args.state
			?.save({ lastPublishedAt, lastHash, optedInAt })
			.catch((error) =>
				console.warn(
					"[leaderboard-publisher] could not save state:",
					error instanceof Error ? error.message : error,
				),
			);

	const tick = async () => {
		if (running || now() < retryAt) return;
		running = true;
		try {
			if (!loaded) {
				const saved = await args.state?.load();
				if (saved) ({ lastPublishedAt, lastHash, optedInAt } = saved);
				loaded = true;
			}
			const participation = await args.participation();
			const joinedAt = participation.optedInAt?.getTime() ?? null;
			const reset = !participation.participating || joinedAt !== optedInAt;
			if (
				reset &&
				(lastPublishedAt !== null ||
					lastHash !== null ||
					optedInAt !== joinedAt)
			) {
				lastPublishedAt = null;
				lastHash = null;
				optedInAt = joinedAt;
				await save();
			}
			if (reset) refused = false;
			if (!participation.participating || refused) return;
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
			failures = 0;
			await save();
		} catch (error) {
			const message = error instanceof Error ? error.message : error;
			if (isRefusal(error)) {
				refused = true;
				console.warn(
					"[leaderboard-publisher] the server refused this host; not publishing until the user joins again or the host restarts:",
					message,
				);
				return;
			}
			failures += 1;
			retryAt = now() + retryDelayMs(failures, intervalMs);
			console.warn(
				"[leaderboard-publisher] publish failed, will retry:",
				message,
			);
		} finally {
			running = false;
		}
	};

	const first = setTimeout(
		() => void tick(),
		args.firstDelayMs ?? FIRST_PUBLISH_DELAY_MS,
	);
	const interval = setInterval(() => void tick(), intervalMs);
	first.unref?.();
	interval.unref?.();
	return () => {
		clearTimeout(first);
		clearInterval(interval);
	};
}
