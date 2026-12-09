import type { SessionStatus } from "@superset/chat/protocol";

export function chatSessionChrome(input: {
	hasPlaceholder: boolean;
	historyShown: boolean;
	sessionStatus: SessionStatus | undefined;
	settled: boolean;
	connection: "connecting" | "open" | "closed";
}): {
	showPlaceholder: boolean;
	launchLost: boolean;
	banner: "ended" | "reconnecting" | null;
} {
	const waiting = input.hasPlaceholder && !input.historyShown;
	const dead = input.sessionStatus === "dead";
	return {
		showPlaceholder:
			waiting &&
			(input.sessionStatus === undefined ||
				input.sessionStatus === "starting" ||
				input.sessionStatus === "running"),
		launchLost: waiting && dead,
		banner: dead
			? "ended"
			: input.settled && input.connection !== "open"
				? "reconnecting"
				: null,
	};
}
