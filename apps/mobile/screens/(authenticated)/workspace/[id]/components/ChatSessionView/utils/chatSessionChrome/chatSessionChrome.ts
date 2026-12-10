import type { SessionStatus } from "@superset/chat/protocol";

const WAITING: readonly (SessionStatus | undefined)[] = [
	"starting",
	"running",
	"idle",
	"awaiting_input",
];

export function chatSessionChrome(input: {
	hasPlaceholder: boolean;
	historyShown: boolean;
	sessionStatus: SessionStatus | undefined;
	settled: boolean;
	connection: "connecting" | "open" | "closed";
}): {
	launch: "waiting" | "done" | "lost" | null;
	banner: "ended" | "reconnecting" | null;
} {
	const { sessionStatus, connection } = input;
	const waiting =
		WAITING.includes(sessionStatus) ||
		(sessionStatus === undefined && connection !== "open");
	return {
		launch: !input.hasPlaceholder
			? null
			: input.historyShown
				? "done"
				: waiting
					? "waiting"
					: "lost",
		banner:
			sessionStatus === "dead"
				? "ended"
				: input.settled && connection !== "open"
					? "reconnecting"
					: null,
	};
}
