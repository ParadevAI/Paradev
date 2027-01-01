import {
	type AwaitedSync,
	GIVE_UP_MS,
	isStillAwaited,
	type SyncedInstallation,
} from "../syncPollMs";

export type SyncAnswer = "loading" | "failed" | "synced";

/**
 * What an empty repository list means. Only a finished sync says there are
 * none. The API records no failed sync, so one that does not finish in time
 * counts as failed; the screen keeps asking, and shows a list that comes late.
 */
export function syncAnswer(
	installations: readonly SyncedInstallation[],
	awaited: AwaitedSync | null,
	now: number,
): SyncAnswer {
	if (
		awaited?.request &&
		installations.some((installation) => isStillAwaited(installation, awaited))
	) {
		return awaited.request === "failed" || now >= awaited.until
			? "failed"
			: "loading";
	}
	const unsynced = installations.filter(
		({ lastSyncedAt }) => lastSyncedAt === null,
	);
	if (unsynced.length === 0) return "synced";
	return unsynced.some(
		({ createdAt }) => now - createdAt.getTime() < GIVE_UP_MS,
	)
		? "loading"
		: "failed";
}
