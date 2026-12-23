export interface IdleStopFlow {
	sleepUntil(at: Date): Promise<void>;
	/** Stops the box when its Dev is idle for long enough; else the time to wake at next, or null when no wait is needed. */
	due(at: Date): Promise<Date | null>;
}

/** The one run that waits to stop a Dev's idle box: it sleeps on while the Dev works. */
export async function runIdleStop(at: Date, flow: IdleStopFlow): Promise<void> {
	// Called unbound: a workflow step called as a method has its `this` serialized as an argument.
	const { sleepUntil, due } = flow;
	let next: Date | null = at;
	while (next) {
		await sleepUntil(next);
		next = await due(next);
	}
}
