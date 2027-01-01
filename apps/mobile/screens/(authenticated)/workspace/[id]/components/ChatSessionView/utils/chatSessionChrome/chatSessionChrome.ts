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
	/** A cloud box shows no connection state, as on desktop: its wake is not an outage. */
	sandbox: boolean;
}): {
	launch: "waiting" | "done" | "lost" | null;
	banner: "ended" | "reconnecting" | null;
	/** False while the turn can have ended without this copy knowing. */
	clockRuns: boolean;
} {
	const { sessionStatus, connection } = input;
	const waiting =
		WAITING.includes(sessionStatus) ||
		(sessionStatus === undefined && connection !== "open");
	const launch = !input.hasPlaceholder
		? null
		: input.historyShown
			? "done"
			: waiting
				? "waiting"
				: "lost";
	return {
		launch,
		clockRuns: connection === "open" && launch !== "waiting",
		banner:
			sessionStatus === "dead"
				? "ended"
				: input.settled && connection !== "open" && !input.sandbox
					? "reconnecting"
					: null,
	};
}
