const SAME_START_MS = 2_000;

/** When the host process started, from an uptime it reported at `answeredAt`. */
export function hostStartedAt(
	uptimeSeconds: number | undefined,
	answeredAt: number,
): number | null {
	return uptimeSeconds === undefined ? null : answeredAt - uptimeSeconds * 1000;
}

/**
 * A host that started within `windowMs` may not have listed every session again
 * yet. It counts once per start, and only where sessions are expected back: a
 * new workspace has none to wait for.
 */
export function hostJustStarted(state: {
	startedAt: number | null;
	settledStart: number | null;
	expectsSessions: boolean;
	now: number;
	windowMs: number;
}): boolean {
	const { startedAt, settledStart } = state;
	if (startedAt === null || !state.expectsSessions) return false;
	if (
		settledStart !== null &&
		Math.abs(startedAt - settledStart) < SAME_START_MS
	)
		return false;
	return state.now - startedAt < state.windowMs;
}
