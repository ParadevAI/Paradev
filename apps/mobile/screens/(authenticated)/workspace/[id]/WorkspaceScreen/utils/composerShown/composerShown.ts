/** A fresh chat queues what is typed, so its composer does not wait for the box. */
export function composerShown(state: {
	incompatible: boolean;
	failedCreate: boolean;
	blankChat: boolean;
	activeTerminal: boolean;
	hostKnown: boolean;
	storedChat: boolean;
	launching: boolean;
	freshChat: boolean;
}): boolean {
	if (state.incompatible) return false;
	if (state.failedCreate || state.blankChat) return true;
	return (
		state.activeTerminal &&
		(state.hostKnown || state.storedChat || state.launching || state.freshChat)
	);
}
