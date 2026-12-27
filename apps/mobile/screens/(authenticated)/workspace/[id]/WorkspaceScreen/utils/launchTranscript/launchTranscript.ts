import { emptySnapshot, type SessionSnapshot } from "@superset/chat/core";

const TURN_ID = "launch";

export function launchTranscript(
	prompt: string,
	startedAtMs: number,
): SessionSnapshot {
	return {
		...emptySnapshot(),
		turns: new Map([
			[TURN_ID, { id: TURN_ID, status: "running", startedAtMs }],
		]),
		items: new Map([
			[
				"launch-prompt",
				{
					turnId: TURN_ID,
					item: {
						id: "launch-prompt",
						kind: "user_message",
						startedAtMs,
						completedAtMs: startedAtMs,
						content: [{ type: "text", text: prompt }],
					},
				},
			],
		]),
	};
}
