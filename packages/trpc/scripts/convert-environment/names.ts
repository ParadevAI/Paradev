/** Older than this, scratch belongs to a run that is gone: the longest run takes about 128 minutes. */
export const SWEEP_AGE_MS = 3 * 60 * 60 * 1000;

const SCRATCH = /^conv-[0-9a-f]{8}-[0-9a-f]{6}-[a-z0-9-]+$/;

export const newRunId = () => crypto.randomUUID().slice(0, 6);

export const runPrefix = (environmentId: string, runId: string) =>
	`conv-${environmentId.slice(0, 8)}-${runId}-`;

export const isScratch = (name: string, prefix = "conv-") =>
	SCRATCH.test(name) && name.startsWith(prefix);
