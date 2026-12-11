/** A cloud box's sessions are unknown until the box is reached and lists them. */
export function sessionsUnknown(state: {
	listed: boolean;
	cloud: boolean;
	resolving: boolean;
	hostKnown: boolean;
}): boolean {
	return (
		!state.listed || (state.cloud && (state.resolving || !state.hostKnown))
	);
}
