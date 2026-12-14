export const LONGEST_RUN_MS = 128 * 60 * 1000;
/** Older than this, scratch belongs to a run that is gone. */
export const SWEEP_AGE_MS = 6 * 60 * 60 * 1000;

const SCRATCH = /^conv-[0-9a-f]{8}-[0-9a-f]{6}-[a-z0-9-]+$/;

export const newRunId = () => crypto.randomUUID().slice(0, 6);

export const runPrefix = (environmentId: string, runId: string) =>
	`conv-${environmentId.slice(0, 8)}-${runId}-`;

export const isScratch = (name: string, prefix = "conv-") =>
	SCRATCH.test(name) && name.startsWith(prefix);

/**
 * A create the SDK sent again after a dropped answer can find the box the first try made. Only a
 * name under this run's prefix, which holds this process's run id, is this run's own box.
 */
export async function createOwnScratch<T>(
	name: string,
	runPrefix: string,
	create: () => Promise<T>,
	existing: () => Promise<T>,
): Promise<T> {
	try {
		return await create();
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		if (!isScratch(name, runPrefix) || !/already exists/.test(message))
			throw error;
		return existing();
	}
}
