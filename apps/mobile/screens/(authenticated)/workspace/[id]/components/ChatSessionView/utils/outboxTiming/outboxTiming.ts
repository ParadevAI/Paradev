import type { OutboxEntry } from "@superset/chat/core";
import { notRunningSessionId } from "@superset/chat/protocol";

const short = (id: string) => id.slice(0, 8);

/** Each unsent prompt as `<client id>:<state>/<attempts>`, with the kind of error when it failed; never the prompt text or the error's words. */
export function outboxTiming(entries: readonly OutboxEntry[]): string {
	if (entries.length === 0) return "-";
	return entries
		.map((entry) => {
			const base = `${short(entry.clientId)}:${entry.state}/${entry.attempts}`;
			if (!entry.lastError) return base;
			const kind =
				notRunningSessionId(entry.lastError) === null ? "other" : "not-running";
			return `${base}:${kind}`;
		})
		.join(",");
}

/** What can hold a prompt back: the stream, the session, the host and the screen. */
export function sendGateTiming(state: {
	sessionId: string;
	connection: string;
	status: string;
	hostReady: boolean | undefined;
	held: boolean;
	pending: number;
}): string {
	return [
		`session=${short(state.sessionId)}`,
		`conn=${state.connection}`,
		`status=${state.status}`,
		`hostReady=${state.hostReady ?? "-"}`,
		`held=${state.held}`,
		`pending=${state.pending}`,
	].join(" ");
}
