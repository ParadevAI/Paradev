import type { OutboxEntry } from "@superset/chat/core";

const short = (id: string) => id.slice(0, 8);

/** Each unsent prompt as `<client id>:<state>/<attempts>`, with the host's error when it failed; never the prompt text. */
export function outboxTiming(entries: readonly OutboxEntry[]): string {
	if (entries.length === 0) return "-";
	return entries
		.map((entry) => {
			const base = `${short(entry.clientId)}:${entry.state}/${entry.attempts}`;
			return entry.lastError ? `${base}:${entry.lastError.slice(0, 80)}` : base;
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
