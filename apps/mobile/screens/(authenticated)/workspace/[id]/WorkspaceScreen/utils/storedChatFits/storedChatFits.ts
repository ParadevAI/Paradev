/** The stored copy shows while the box's list is unknown and no live view can mount, as desktop shows it with no client. */
export function storedChatFits(state: {
	sessionsUnknown: boolean;
	liveChat: boolean;
	hostKnown: boolean;
	incompatible: boolean;
}): boolean {
	return (
		state.sessionsUnknown &&
		!(state.liveChat && state.hostKnown) &&
		!state.incompatible
	);
}
