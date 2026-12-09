export function chatSessionChrome(input: {
	hasPlaceholder: boolean;
	historyShown: boolean;
	sessionDead: boolean;
	/** The first attach has opened or failed. */
	settled: boolean;
	connection: "connecting" | "open" | "closed";
	ready: boolean;
}): { showPlaceholder: boolean; banner: "ended" | "reconnecting" | null } {
	const down = input.settled && input.connection !== "open" && input.ready;
	return {
		showPlaceholder:
			input.hasPlaceholder && !input.historyShown && !input.sessionDead,
		banner: input.sessionDead ? "ended" : down ? "reconnecting" : null,
	};
}
