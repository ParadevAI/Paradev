const POLL_MS = 3_000;
export const GIVE_UP_MS = 45_000;
const FIRST_SYNC_MS = 10 * 60_000;

export interface SyncedInstallation {
	id: string;
	lastSyncedAt: Date | null;
	createdAt: Date;
}

/** A sync that may come: when each installation had last synced, and when to stop asking. */
export interface AwaitedSync {
	before: Record<string, number | undefined>;
	until: number;
	/** The sync this screen asked for; null when a change on GitHub may start one. */
	request: "sent" | "failed" | null;
}

export function awaitSync(
	installations: readonly SyncedInstallation[],
	now: number,
	request: AwaitedSync["request"],
): AwaitedSync {
	return {
		before: Object.fromEntries(
			installations.map(({ id, lastSyncedAt }) => [
				id,
				lastSyncedAt?.getTime(),
			]),
		),
		until: now + GIVE_UP_MS,
		request,
	};
}

export function isStillAwaited(
	{ id, lastSyncedAt }: SyncedInstallation,
	awaited: AwaitedSync,
): boolean {
	return awaited.before[id] === lastSyncedAt?.getTime();
}

/** How soon to ask again: nothing tells the phone that GitHub finished. */
export function syncPollMs(
	installations: readonly SyncedInstallation[],
	awaited: AwaitedSync | null,
	now: number,
): number | false {
	const waiting = installations.some(
		(installation) =>
			(installation.lastSyncedAt === null &&
				now - installation.createdAt.getTime() < FIRST_SYNC_MS) ||
			(awaited !== null &&
				now < awaited.until &&
				isStillAwaited(installation, awaited)),
	);
	return waiting ? POLL_MS : false;
}
