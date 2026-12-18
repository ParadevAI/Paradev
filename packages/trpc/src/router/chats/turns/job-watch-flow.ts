/**
 * How long the watcher waits for the box's event before it asks the box. The
 * last wait repeats, so a job whose event is lost is found within it.
 */
export const JOB_BACKOFF_MS = [
	10_000, 20_000, 40_000, 80_000, 160_000, 240_000,
] as const;

const backoffAt = (index: number) =>
	JOB_BACKOFF_MS[Math.min(index, JOB_BACKOFF_MS.length - 1)] as number;

/** Where a job is: still running, ended (its row says how), or its row is gone with its Dev or chat. */
export type JobState = "running" | "ended" | "gone";

export interface JobWatchFlow {
	/** True when the box's event came, false after `ms`. */
	untilEvent(ms: number): Promise<boolean>;
	check(): Promise<JobState>;
	end(): Promise<void>;
}

/** One job, from its start to its end: wait for the event or the backoff, then check. */
export async function runJobWatch(flow: JobWatchFlow): Promise<JobState> {
	// Called unbound: a workflow step called as a method has its `this` serialized as an argument.
	const { untilEvent, check, end } = flow;
	for (let attempt = 0; ; attempt++) {
		await untilEvent(backoffAt(attempt));
		const state = await check();
		if (state === "running") continue;
		if (state === "ended") await end();
		return state;
	}
}
