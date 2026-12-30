const POLL_MS = 3_000;
const GIVE_UP_MS = 45_000;
const FIRST_SYNC_MS = 10 * 60_000;

interface SyncedInstallation {
	id: string;
	lastSyncedAt: Date | null;
	createdAt: Date;
}

/** A change made on GitHub: when each installation had last synced, and when to stop asking. */
export interface AwaitedSync {
	before: Record<string, number | undefined>;
	until: number;
}

export function awaitSync(
	installations: readonly SyncedInstallation[],
	now: number,
): AwaitedSync {
	return {
		before: Object.fromEntries(
			installations.map(({ id, lastSyncedAt }) => [
				id,
				lastSyncedAt?.getTime(),
			]),
		),
		until: now + GIVE_UP_MS,
	};
}

/** A first sync that failed leaves no trace but a date that never comes. */
export function isFirstSyncRunning(
	{ lastSyncedAt, createdAt }: Omit<SyncedInstallation, "id">,
	now: number,
): boolean {
	return lastSyncedAt === null && now - createdAt.getTime() < FIRST_SYNC_MS;
}

/** How soon to ask again: nothing tells the phone that GitHub finished. */
export function syncPollMs(
	installations: readonly SyncedInstallation[],
	awaited: AwaitedSync | null,
	now: number,
): number | false {
	const waiting = installations.some(
		(installation) =>
			isFirstSyncRunning(installation, now) ||
			(awaited !== null &&
				now < awaited.until &&
				awaited.before[installation.id] ===
					installation.lastSyncedAt?.getTime()),
	);
	return waiting ? POLL_MS : false;
}
