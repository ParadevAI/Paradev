/** With no session open, the newest chat the API lists opens before the box answers, as desktop's stored tabs do. */
export function storedChatPick(state: {
	tabsHydrated: boolean;
	sessionsUnknown: boolean;
	activeTerminalId: string | null;
	storedSessionId: string | null;
}): string | null {
	return state.tabsHydrated &&
		state.sessionsUnknown &&
		state.activeTerminalId === null
		? state.storedSessionId
		: null;
}
