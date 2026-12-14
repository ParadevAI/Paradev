/** When the host process started, from an uptime it reported at `answeredAt`. */
export function hostStartedAt(
	uptimeSeconds: number | undefined,
	answeredAt: number,
): number | null {
	return uptimeSeconds === undefined ? null : answeredAt - uptimeSeconds * 1000;
}

/** A host that started within `windowMs` may not have listed every session again yet. */
export function hostJustStarted(
	startedAt: number | null,
	now: number,
	windowMs: number,
): boolean {
	return startedAt !== null && now - startedAt < windowMs;
}
