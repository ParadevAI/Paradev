import {
	createAgentSessionClient,
	type SessionClient,
	type Wait,
} from "@superset/chat/client";
import type { Cursor } from "@superset/chat/protocol";
import {
	applyLogEnvelope,
	EMPTY_LOG_TURN,
	type FollowedTurn,
	joinLogTurns,
	type LogTurn,
	logTurnPage,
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

/** One session the turn ran in: what is loaded of the turn there, and where the page before it ends. */
interface FollowedSession {
	sessionId: string;
	client: SessionClient;
	seen: LogTurn;
	before: Cursor | null;
	stopStream: () => void;
}

/** Log events per page: a turn's text and each of its tool calls are two. */
export const LOG_PAGE_SIZE = 100;
const RETRY_MS = 2_000;
const ROLLOVER_RECHECK_MS = 15_000;

const defaultRecheck: Wait = (callback, delayMs) => {
	const timer = setTimeout(callback, delayMs);
	return () => clearTimeout(timer);
};

const blocksIn = (seen: LogTurn) => logTurnStream(seen).blocks.length;

/**
 * Follows one function turn in its chat's session log on the realtime service: the newest page first, then the live
 * stream from there, and a page further back at each `loadOlder` until the turn's start. A reconnect goes on from the
 * last cursor. While the turn runs it asks again for the ticket: the session may not be made yet, or may roll over to a
 * new one between steps, and the new session is followed with what was seen before kept. A refused or missing
 * `debug.sessionLog` means no live view, and no error.
 */
export function followSessionLog(options: {
	ticket: () => Promise<SessionLogTicket | null>;
	turnId: string;
	onStream: (stream: TurnStream) => void;
	fetch?: typeof fetch;
	createWebSocket?: (url: string) => WebSocket;
	wait?: Wait;
	recheck?: Wait;
	now?: () => number;
}): FollowedTurn {
	const { turnId } = options;
	const recheck = options.recheck ?? defaultRecheck;
	const sessions: FollowedSession[] = [];
	let stopped = false;
	let loadingOlder = false;
	let cancelRecheck = () => {};
	let cancelRetry = () => {};

	const show = () => {
		if (stopped) return;
		const seen = sessions.reduce(
			(earlier, session) => joinLogTurns(earlier, session.seen),
			EMPTY_LOG_TURN,
		);
		const older = sessions.some((session) => session.before)
			? loadingOlder
				? "loading"
				: "more"
			: undefined;
		options.onStream(logTurnStream(seen, older));
	};

	const readPage = async (session: FollowedSession, before: Cursor | null) => {
		const page = await session.client.getItems({
			...(before ? { before } : {}),
			limit: LOG_PAGE_SIZE,
		});
		const envelopes = page.ok ? page.envelopes : [];
		const { seen, startsBefore } = logTurnPage(turnId, envelopes);
		return {
			seen,
			before: page.ok && startsBefore ? page.nextBefore : null,
			newest: envelopes.at(-1)?.cursor ?? null,
		};
	};

	const isFollowed = (session: FollowedSession) =>
		!stopped && sessions.at(-1) === session;

	const open = async (session: FollowedSession): Promise<void> => {
		const page = await readPage(session, null).catch(() => null);
		if (!isFollowed(session)) return;
		if (!page) {
			cancelRetry = recheck(() => void open(session), RETRY_MS);
			return;
		}
		session.seen = page.seen;
		session.before = page.before;
		if (page.seen.order.length > 0) show();
		const stream = session.client.subscribe({
			since: page.newest,
			onEnvelope: (envelope) => {
				const next = applyLogEnvelope(session.seen, turnId, envelope);
				if (next === session.seen) return;
				session.seen = next;
				show();
			},
			onReset: () => {
				stream.close();
				session.before = null;
				void open(session);
			},
		});
		session.stopStream = stream.close;
	};

	const follow = (first: SessionLogTicket) => {
		const last = sessions.at(-1);
		if (stopped || first.sessionId === last?.sessionId) return;
		last?.stopStream();
		cancelRetry();
		let unused: SessionLogTicket | null = first;
		const session: FollowedSession = {
			sessionId: first.sessionId,
			client: createAgentSessionClient({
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
				fetch: options.fetch,
				createWebSocket: options.createWebSocket,
				wait: options.wait,
				now: options.now,
			}),
			seen: EMPTY_LOG_TURN,
			before: null,
			stopStream: () => {},
		};
		sessions.push(session);
		void open(session);
	};

	const check = () => {
		options.ticket().then(
			(ticket) => {
				if (stopped) return;
				if (ticket) follow(ticket);
				cancelRecheck = recheck(
					check,
					sessions.length > 0 ? ROLLOVER_RECHECK_MS : RETRY_MS,
				);
			},
			() => {},
		);
	};
	check();

	const loadOlder = async () => {
		const session = sessions.findLast((candidate) => candidate.before);
		if (!session || loadingOlder || stopped) return;
		loadingOlder = true;
		show();
		const had = blocksIn(session.seen);
		try {
			while (session.before && !stopped && blocksIn(session.seen) <= had) {
				const from = session.before;
				const page = await readPage(session, from);
				if (session.before !== from) break;
				session.seen = joinLogTurns(page.seen, session.seen);
				session.before = page.before;
			}
		} catch {}
		loadingOlder = false;
		show();
	};

	return {
		loadOlder: () => void loadOlder(),
		stop() {
			stopped = true;
			cancelRecheck();
			cancelRetry();
			for (const session of sessions) {
				session.stopStream();
				session.client.close();
			}
		},
	};
}
