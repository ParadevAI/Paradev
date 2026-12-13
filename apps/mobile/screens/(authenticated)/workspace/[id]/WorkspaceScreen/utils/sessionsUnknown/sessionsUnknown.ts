/** Sessions are unknown until the workspace is resolved and, for a cloud box, until it is reached and lists them. */
export function sessionsUnknown(state: {
	listed: boolean;
	cloud: boolean;
	resolving: boolean;
	hostKnown: boolean;
}): boolean {
	return !state.listed || state.resolving || (state.cloud && !state.hostKnown);
}
