/**
 * Any change to the native header rebuilds its buttons, which closes an open
 * menu. A cloud workspace's menu stays as it opened until the wake settles.
 */
export function sessionsMenuHeld(state: {
	cloud: boolean;
	hostKnown: boolean;
	listed: boolean;
	settling: boolean;
}): boolean {
	return state.cloud && (!state.hostKnown || !state.listed || state.settling);
}
