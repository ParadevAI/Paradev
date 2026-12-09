/** Older than this, a scratch box or drive belongs to a run that is gone: a scratch box lives at most an hour. */
export const SWEEP_AGE_MS = 2 * 60 * 60 * 1000;

const SCRATCH = /^conv-[0-9a-f]{8}-[0-9a-z]{6}-[a-z0-9-]+$/;

export function newRunId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(6));
	return Array.from(bytes, (byte) => (byte % 36).toString(36)).join("");
}

/** Every box and drive a run makes starts with this; cleanup deletes by it. */
export function runPrefix(environmentId: string, runId: string): string {
	return `conv-${environmentId.slice(0, 8)}-${runId}-`;
}

export function isScratch(name: string, prefix = "conv-"): boolean {
	return SCRATCH.test(name) && name.startsWith(prefix);
}
