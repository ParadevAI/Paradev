import { createAgentSessionClient, type Wait } from "@superset/chat/client";
import {
	applyLogEnvelope,
	EMPTY_LOG_TURN,
	type LogTurn,
	logTurnStream,
	type TurnStream,
} from "@superset/chats-sync";

/** What `chats.debug.sessionLog` returns: a debug ticket for a Dev's session log in a chat. */
export interface SessionLogTicket {
	sessionId: string;
	baseUrl: string;
	ticket: string;
	expiresInSeconds: number;
}

const NO_SESSION_RECHECK_MS = 2_000;
const ROLLOVER_RECHECK_MS = 15_000;

const defaultRecheck: Wait = (callback, delayMs) => {
	const timer = setTimeout(callback, delayMs);
	return () => clearTimeout(timer);
};

function joined(before: LogTurn, after: LogTurn): LogTurn {
	return {
		order: [
			...before.order,
			...after.order.filter((id) => !(id in before.items)),
		],
		items: { ...before.items, ...after.items },
	};
}

/**
 * Follows one function turn in its chat's session log on the realtime service, as the agent chat pane follows an
 * agent session: the log replays, then streams live, and a reconnect goes on from the last cursor. While the turn runs
 * it asks again for the ticket: the session may not be made yet, or may roll over to a new one between steps, and the
 * new session is followed with what was seen before kept. A refused or missing `debug.sessionLog` means no live view, and no
 * error. Returns a function that stops.
 */
export function followSessionLog(options: {
	ticket: () => Promise<SessionLogTicket | null>;
	turnId: string;
	onStream: (stream: TurnStream) => void;
	createWebSocket?: (url: string) => WebSocket;
	wait?: Wait;
	recheck?: Wait;
	now?: () => number;
}): () => void {
	const recheck = options.recheck ?? defaultRecheck;
	let stopped = false;
	let current: { sessionId: string; close(): void } | null = null;
	let earlier = EMPTY_LOG_TURN;
	let seen = EMPTY_LOG_TURN;
	let cancelRecheck = () => {};

	const follow = (first: SessionLogTicket) => {
		if (stopped || first.sessionId === current?.sessionId) return;
		current?.close();
		earlier = joined(earlier, seen);
		seen = EMPTY_LOG_TURN;
		let unused: SessionLogTicket | null = first;
		const client = createAgentSessionClient({
			sessionId: first.sessionId,
			api: {
				access: async () => {
					const ticket = unused ?? (await options.ticket());
					unused = null;
					if (!ticket) throw new Error("The session log is gone");
					if (ticket.sessionId !== first.sessionId) {
						follow(ticket);
						throw new Error("The session rolled over");
					}
					return ticket;
				},
				prompt: () => Promise.reject(new Error("Read only")),
				interrupt: () => Promise.reject(new Error("Read only")),
			},
			createWebSocket: options.createWebSocket,
			wait: options.wait,
			now: options.now,
		});
		const stream = client.subscribe({
			onEnvelope: (envelope) => {
				const next = applyLogEnvelope(seen, options.turnId, envelope);
				if (next === seen) return;
				seen = next;
				options.onStream(logTurnStream(joined(earlier, seen)));
			},
		});
		current = {
			sessionId: first.sessionId,
			close: () => {
				stream.close();
				client.close();
			},
		};
	};

	const check = () => {
		options.ticket().then(
			(ticket) => {
				if (stopped) return;
				if (ticket) follow(ticket);
				cancelRecheck = recheck(
					check,
					current ? ROLLOVER_RECHECK_MS : NO_SESSION_RECHECK_MS,
				);
			},
			() => {},
		);
	};
	check();
	return () => {
		stopped = true;
		cancelRecheck();
		current?.close();
	};
}
