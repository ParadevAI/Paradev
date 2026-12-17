import { createAgentSessionClient, type Wait } from "@superset/chat/client";
import {
	applyLogEnvelope,
	EMPTY_LOG_TURN,
	logTurnStream,
	type TurnStream,
} from "@superset/chats-sync";

/** What `chats.watchSessionLog` returns: a read ticket for a Dev's session log in a chat. */
export interface SessionLogTicket {
	sessionId: string;
	baseUrl: string;
	ticket: string;
	expiresInSeconds: number;
}

/**
 * Follows one function turn in its chat's session log on the realtime service, as the agent chat pane follows an
 * agent session: the log replays, then streams live, and a reconnect goes on from the last cursor. No ticket (no
 * session yet, or an API without `watchSessionLog`) means no live view, and no error. Returns a function that stops.
 */
export function followSessionLog(options: {
	ticket: () => Promise<SessionLogTicket | null>;
	turnId: string;
	onStream: (stream: TurnStream) => void;
	createWebSocket?: (url: string) => WebSocket;
	wait?: Wait;
	now?: () => number;
}): () => void {
	let stopped = false;
	let close = () => {};
	options.ticket().then(
		(first) => {
			if (stopped || !first) return;
			let unused: SessionLogTicket | null = first;
			const client = createAgentSessionClient({
				sessionId: first.sessionId,
				api: {
					access: async () => {
						const ticket = unused ?? (await options.ticket());
						unused = null;
						if (!ticket) throw new Error("The session log is gone");
						return ticket;
					},
					prompt: () => Promise.reject(new Error("Read only")),
					interrupt: () => Promise.reject(new Error("Read only")),
				},
				createWebSocket: options.createWebSocket,
				wait: options.wait,
				now: options.now,
			});
			let seen = EMPTY_LOG_TURN;
			const stream = client.subscribe({
				onEnvelope: (envelope) => {
					const next = applyLogEnvelope(seen, options.turnId, envelope);
					if (next === seen) return;
					seen = next;
					options.onStream(logTurnStream(seen));
				},
			});
			close = () => {
				stream.close();
				client.close();
			};
		},
		() => {},
	);
	return () => {
		stopped = true;
		close();
	};
}
