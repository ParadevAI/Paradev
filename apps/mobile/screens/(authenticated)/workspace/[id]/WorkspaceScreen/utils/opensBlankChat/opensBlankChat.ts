/** A workspace the host lists with no sessions opens on a blank chat; the first send starts it. */
export function opensBlankChat(state: {
	hostKnown: boolean;
	listed: boolean;
	empty: boolean;
	launching: boolean;
	failedCreate: boolean;
}): boolean {
	return (
		state.hostKnown &&
		state.listed &&
		state.empty &&
		!state.launching &&
		!state.failedCreate
	);
}
