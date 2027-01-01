import type { SessionUpdate } from "@agentclientprotocol/sdk";
import type { Task } from "@superset/chats-core";
import type {
	ApiDev,
	ApiRunningTurn,
	ApiThread,
	RealtimeEvent,
	SyncSignal,
	TurnEndReason,
} from "../api-types/api-types.ts";
import {
	applySessionUpdate,
	askedDevId,
	EMPTY_STREAM,
	type TurnStream,
	toolRunning,
} from "../live-turn/live-turn.ts";

/** A Dev working in a group: waking its box, then running a turn whose stream the app may be watching. */
export interface LiveTurn {
	devId: string;
	groupId: string;
	/** Null while the box wakes; `turn.started` names the turn. */
	turnId: string | null;
	/** Set for a `dev ask` turn: the asking Dev's turn. */
	parentTurnId: string | null;
	phase: "waking" | "running";
	stream: TurnStream;
	/** When this client first heard of the turn (ms); a bootstrap fetched earlier can't end it. */
	since: number;
}

export interface LiveTurns {
	active: LiveTurn[];
	/** Recently ended turns, newest last: a `dev ask` that's over still shows inside the asking turn. */
	finished: LiveTurn[];
	/** Trigger turns running now: quiet work that never shows as "working" in the chat (it ends as a batch). */
	quiet: QuietTurn[];
	/**
	 * Each Dev's last turn in a chat that couldn't finish, until a person writes there, the Dev starts again, or the
	 * server's note says why.
	 */
	failures: FailedTurn[];
	/** The same for each thread where a Dev works, or could not finish; absent while there is none. */
	threads?: Readonly<Record<string, LiveTurns>>;
}

export interface FailedTurn {
	devId: string;
	groupId: string;
	turnId: string;
	/** Why, in the server's words: its note in the chat ends with the same. */
	error: string;
}

/** A trigger turn, kept so its box's status and its `turn.ended` don't bring up (or end) a live row. */
export interface QuietTurn {
	devId: string;
	groupId: string;
	turnId: string;
}

/**
 * What drives the live state: the sync store's signals (realtime events, bootstraps), box stream updates, and a
 * function turn's whole stream as its session log has it so far.
 */
export type LiveAction =
	| SyncSignal
	| { type: "update"; turnId: string; update: SessionUpdate }
	| { type: "stream"; turnId: string; stream: TurnStream }
	/** A thread as the server just gave it: its running turns show, and the others there are over. */
	| {
			type: "thread";
			thread: Pick<ApiThread, "id" | "groupId" | "turns">;
			requestedAt: number;
	  };

export const EMPTY_LIVE: LiveTurns = {
	active: [],
	finished: [],
	quiet: [],
	failures: [],
};

/** How long a new Dev's "getting ready" row outlasts bootstraps that find it still at rest. */
const FIRST_TURN_GRACE_MS = 30_000;

/** Enough for the asks of the turns running now, without holding every stream for the session's lifetime. */
const FINISHED_LIMIT = 20;

const same = (
	turn: Pick<LiveTurn, "devId" | "groupId">,
	devId: string,
	groupId: string,
) => turn.devId === devId && turn.groupId === groupId;

function finish(
	state: LiveTurns,
	ended: (turn: LiveTurn) => boolean,
): LiveTurns {
	const done = state.active.filter(ended);
	if (!done.length) return state;
	// A turn that never reached its stream has nothing to reopen, and no one loads more of one that is over.
	const kept = done
		.filter((t) => t.stream.blocks.length > 0)
		.map((t) => ({ ...t, stream: { ...t.stream, older: undefined } }));
	return {
		...state,
		active: state.active.filter((t) => !ended(t)),
		finished: [...state.finished, ...kept].slice(-FINISHED_LIMIT),
	};
}

function upsert(
	state: LiveTurns,
	devId: string,
	groupId: string,
	change: (turn: LiveTurn | null) => LiveTurn,
): LiveTurns {
	const existing = state.active.find((t) => same(t, devId, groupId)) ?? null;
	const next = change(existing);
	return {
		...state,
		active: existing
			? state.active.map((t) => (t === existing ? next : t))
			: [...state.active, next],
	};
}

/** Drops the trigger turns of a Dev in a group: one turn runs per Dev, so whatever comes next isn't one of them. */
function unquiet(state: LiveTurns, devId: string, groupId: string): LiveTurns {
	const quiet = state.quiet.filter((q) => !same(q, devId, groupId));
	return quiet.length === state.quiet.length ? state : { ...state, quiet };
}

/**
 * A trigger turn starting: the "waking" row its box brought up (before the server could say whose turn it was) goes
 * without a trace, and the turn is remembered as quiet until it ends.
 */
function startQuiet(
	state: LiveTurns,
	{ devId, groupId, turnId }: QuietTurn,
): LiveTurns {
	if (state.quiet.some((q) => q.turnId === turnId)) return state;
	const active = state.active.filter(
		(t) => !(same(t, devId, groupId) && t.turnId === null),
	);
	return {
		...state,
		active,
		quiet: [
			...unquiet(state, devId, groupId).quiet,
			{ devId, groupId, turnId },
		],
	};
}

function clearFailures(
	state: LiveTurns,
	cleared: (failure: FailedTurn) => boolean,
): LiveTurns {
	const failures = state.failures.filter((failure) => !cleared(failure));
	return failures.length === state.failures.length
		? state
		: { ...state, failures };
}

const startedAgain = (state: LiveTurns, devId: string, groupId: string) =>
	clearFailures(state, (failure) => same(failure, devId, groupId));

const isQuiet = (state: LiveTurns, devId: string, groupId: string) =>
	state.quiet.some((q) => same(q, devId, groupId));

const fresh = (devId: string, groupId: string, since: number): LiveTurn => ({
	devId,
	groupId,
	turnId: null,
	parentTurnId: null,
	phase: "waking",
	stream: EMPTY_STREAM,
	since,
});

function applyEvent(
	state: LiveTurns,
	event: RealtimeEvent,
	at: number,
): LiveTurns {
	switch (event.type) {
		case "dev.status": {
			const { devId, groupId, status } = event;
			if (
				(status === "waking" || status === "running") &&
				isQuiet(state, devId, groupId)
			)
				return state;
			if (status === "waking")
				return upsert(
					startedAgain(state, devId, groupId),
					devId,
					groupId,
					(t) => t ?? fresh(devId, groupId, at),
				);
			if (status === "running")
				return upsert(
					startedAgain(state, devId, groupId),
					devId,
					groupId,
					(t) => ({
						...(t ?? fresh(devId, groupId, at)),
						phase: "running",
					}),
				);
			// Idle or stopped: whatever this client thought was running there is over (also covers a missed `turn.ended`).
			return finish(unquiet(state, devId, groupId), (t) =>
				same(t, devId, groupId),
			);
		}
		case "turn.started": {
			const { devId, groupId, turnId, parentTurnId, triggerId } = event;
			if (triggerId) return startQuiet(state, { devId, groupId, turnId });
			const again = startedAgain(
				unquiet(state, devId, groupId),
				devId,
				groupId,
			);
			return upsert(again, devId, groupId, (t) => ({
				...(t ?? fresh(devId, groupId, at)),
				// A new turn (a newer message restarted it) starts with an empty stream.
				...(t?.turnId && t.turnId !== turnId ? { stream: EMPTY_STREAM } : {}),
				...(t && t.turnId !== turnId ? { since: Math.max(t.since, at) } : {}),
				turnId,
				parentTurnId: parentTurnId ?? null,
				phase: "running",
			}));
		}
		case "turn.ended":
			if (
				event.triggerId ||
				state.quiet.some((q) => q.turnId === event.turnId)
			) {
				const quiet = state.quiet.filter((q) => q.turnId !== event.turnId);
				return quiet.length === state.quiet.length
					? state
					: { ...state, quiet };
			}
			return settle(
				event.reason === "replaced"
					? handOver(state, event, at)
					: finish(
							state,
							(t) =>
								same(t, event.devId, event.groupId) &&
								(t.turnId === event.turnId || t.turnId === null),
						),
				event,
				state.active.find((t) => t.turnId === event.turnId),
			);
		// The turn's last words arrive as the message: its live view would show them twice until `turn.ended`. A row whose
		// turn this client never heard start (a new Dev's first) is that Dev's in that chat.
		case "message.created": {
			const { turnId, authorDevId, authorId, groupId, text } = event.message;
			const read = authorDevId
				? state
				: clearFailures(
						state,
						(failure) =>
							failure.groupId === groupId &&
							(authorId !== null || text.endsWith(failure.error)),
					);
			if (!event.endsTurn || !turnId) return read;
			return finish(
				read,
				(t) =>
					t.turnId === turnId ||
					(t.turnId === null &&
						authorDevId !== null &&
						same(t, authorDevId, groupId)),
			);
		}
		default:
			return state;
	}
}

/** A replaced turn's row waits for the newer turn that replaced it, so the Dev shows working between the two. */
function handOver(
	state: LiveTurns,
	{
		devId,
		groupId,
		turnId,
	}: { devId: string; groupId: string; turnId: string },
	at: number,
): LiveTurns {
	const ended = state.active.find(
		(t) => same(t, devId, groupId) && t.turnId === turnId,
	);
	if (!ended) return state;
	const waiting: LiveTurn = { ...fresh(devId, groupId, at), phase: "running" };
	return {
		...finish(state, (t) => t === ended),
		active: state.active.map((t) => (t === ended ? waiting : t)),
	};
}

/** Ends that are no outcome of the Dev's work: a turn stopped this way never says it couldn't finish. */
const STOPPED = new Set<TurnEndReason>(["cancelled", "replaced", "deleted"]);

/**
 * A turn that failed in the chat says so, unless it was stopped or the chat says it already; a `dev ask` turn shows
 * inside the asking turn instead.
 */
function settle(
	state: LiveTurns,
	event: Extract<RealtimeEvent, { type: "turn.ended" }>,
	known: LiveTurn | undefined,
): LiveTurns {
	if (event.parentTurnId || known?.parentTurnId) return state;
	const { devId, groupId, turnId, error } = event;
	if (!error || event.noted || (event.reason && STOPPED.has(event.reason))) {
		return startedAgain(state, devId, groupId);
	}
	return {
		...state,
		failures: [
			...startedAgain(state, devId, groupId).failures,
			{ devId, groupId, turnId, error },
		],
	};
}

/** A turn a bootstrap found running, shown as its `turn.started` would be, unless the app heard a newer one there. */
function startFromBootstrap(
	state: LiveTurns,
	turn: ApiRunningTurn,
	requestedAt: number,
): LiveTurns {
	const { devId, groupId, turnId } = turn;
	const known = state.active.find((t) => same(t, devId, groupId));
	if (known && (known.turnId === turnId || known.since > requestedAt))
		return state;
	return upsert(state, devId, groupId, (t) => ({
		...(t ?? fresh(devId, groupId, requestedAt)),
		...(t?.turnId && t.turnId !== turnId ? { stream: EMPTY_STREAM } : {}),
		turnId,
		parentTurnId: turn.parentTurnId ?? null,
		phase: "running",
	}));
}

const isEmpty = ({ active, quiet, failures }: LiveTurns) =>
	active.length === 0 && quiet.length === 0 && failures.length === 0;

/** Changes one thread's turns; a thread with nothing to show is dropped. */
function changeThread(
	state: LiveTurns,
	threadId: string,
	change: (turns: LiveTurns) => LiveTurns,
): LiveTurns {
	const before = state.threads?.[threadId] ?? EMPTY_LIVE;
	const after = change(before);
	if (after === before) return state;
	const { [threadId]: _before, ...others } = state.threads ?? {};
	return {
		...state,
		threads: isEmpty(after) ? others : { ...others, [threadId]: after },
	};
}

const syncThread = (
	state: LiveTurns,
	{ id, groupId, turns }: Pick<ApiThread, "id" | "groupId" | "turns">,
	requestedAt: number,
	devs: Pick<ApiDev, "id" | "status">[] = [],
): LiveTurns =>
	changeThread(state, id, (live) =>
		liveTurnsReducer(live, {
			type: "bootstrapped",
			devs,
			runningTurns: turns
				.filter(({ status }) => status === "running")
				.map(({ turnId, devId }) => ({ turnId, devId, groupId })),
			requestedAt,
		}),
	);

/** The turns of one thread, as those of a chat. */
export const threadTurns = (state: LiveTurns, threadId: string): LiveTurns =>
	state.threads?.[threadId] ?? EMPTY_LIVE;

/** The app's view of every Dev at work in its chats. Pure, so it's tested without sockets or React. */
export function liveTurnsReducer(
	state: LiveTurns,
	action: LiveAction,
): LiveTurns {
	switch (action.type) {
		case "event": {
			const { event, at } = action;
			return event.type === "thread.event"
				? changeThread(state, event.threadId, (turns) =>
						applyEvent(turns, event.event, at),
					)
				: applyEvent(state, event, at);
		}
		case "thread":
			return syncThread(state, action.thread, action.requestedAt);
		// Getting ready from now, and for a while a bootstrap that still finds the Dev at rest (its box not yet waking)
		// doesn't end it: the turn is on its way.
		case "first-turn":
			return upsert(
				state,
				action.devId,
				action.groupId,
				(t) =>
					t ??
					fresh(action.devId, action.groupId, action.at + FIRST_TURN_GRACE_MS),
			);
		case "bootstrapped": {
			const resting = new Set(
				action.devs
					.filter((m) => m.status === "idle" || m.status === "stopped")
					.map((m) => m.id),
			);
			const quiet = state.quiet.filter((q) => !resting.has(q.devId));
			const listed =
				action.runningTurns &&
				new Set(action.runningTurns.map((turn) => turn.turnId));
			// A Dev that works in another chat is not at rest: its turn here is over when the server doesn't list it.
			const isOver = (t: LiveTurn) =>
				resting.has(t.devId) ||
				(!!listed && t.turnId !== null && !listed.has(t.turnId));
			const settled = finish(
				quiet.length === state.quiet.length ? state : { ...state, quiet },
				(t) => t.since <= action.requestedAt && isOver(t),
			);
			const inChats = (action.runningTurns ?? []).reduce(
				(next, turn) => startFromBootstrap(next, turn, action.requestedAt),
				settled,
			);
			if (!action.threads) return inChats;
			// The server lists each thread with an open turn: nothing runs in the others.
			const listedThreads = new Set(action.threads.map(({ id }) => id));
			const quietThreads = Object.keys(state.threads ?? {})
				.filter((id) => !listedThreads.has(id))
				.map((id) => ({ id, groupId: "", turns: [] }));
			return [...action.threads, ...quietThreads].reduce(
				(next, thread) =>
					syncThread(next, thread, action.requestedAt, action.devs),
				inChats,
			);
		}
		case "update":
		case "stream": {
			const turn = state.active.find((t) => t.turnId === action.turnId);
			if (!turn) {
				const threadId = Object.entries(state.threads ?? {}).find(
					([, { active }]) => active.some((t) => t.turnId === action.turnId),
				)?.[0];
				return threadId
					? changeThread(state, threadId, (turns) =>
							liveTurnsReducer(turns, action),
						)
					: state;
			}
			const stream =
				action.type === "stream"
					? action.stream
					: applySessionUpdate(turn.stream, action.turnId, action.update);
			return stream === turn.stream
				? state
				: {
						...state,
						active: state.active.map((t) =>
							t === turn ? { ...t, stream } : t,
						),
					};
		}
	}
}

/** The Devs' last turns in a chat that couldn't finish, for those not working there now. */
export function chatFailures(state: LiveTurns, groupId: string): FailedTurn[] {
	return state.failures.filter(
		(failure) =>
			failure.groupId === groupId &&
			!state.active.some((t) => same(t, failure.devId, groupId)),
	);
}

/** Groups where a Dev is working right now, for the sidebar's activity dot. */
export function workingGroupIds(state: LiveTurns): Set<string> {
	return new Set(state.active.map((t) => t.groupId));
}

/**
 * Whether a task's Dev is at work on it: the task is in progress and its Dev has a turn running in the task's
 * chat (turn events don't name the task, so a Dev answering a message there while on the task reads as working).
 */
export function workingOnTask(
	state: LiveTurns,
	task: Pick<Task, "chatId" | "assigneeDevId" | "status">,
	/** The task's thread, where its Dev works on it when it has one. */
	threadId?: string,
): boolean {
	if (threadId) return threadTurns(state, threadId).active.length > 0;
	return (
		task.status === "in_progress" &&
		!!task.assigneeDevId &&
		state.active.some(
			(t) => t.groupId === task.chatId && t.devId === task.assigneeDevId,
		)
	);
}

/** Whether `turn` is the nested turn of a `dev ask` in `parent` (same group, the asked Dev). */
function isNestedIn(turn: LiveTurn, parent: LiveTurn, askDevId: string) {
	if (turn.groupId !== parent.groupId || turn.devId !== askDevId) return false;
	// Before `turn.started` names the parent, a waking turn of the Dev being asked right now is that ask.
	return turn.parentTurnId
		? turn.parentTurnId === parent.turnId
		: turn.turnId === null;
}

/** The turn a `dev ask` tool call started on the asked Dev, live or recently finished. */
export function nestedTurn(
	state: LiveTurns,
	parent: LiveTurn,
	askDevId: string,
): LiveTurn | undefined {
	return [...state.active, ...state.finished].find((t) =>
		isNestedIn(t, parent, askDevId),
	);
}

/**
 * Turns shown as their own "working" item in a chat: every live turn there except the nested `dev ask` ones.
 * `devs` (the chat's) resolve an ask by name.
 */
export function chatTurns(
	state: LiveTurns,
	groupId: string,
	devs: { id: string; name: string }[],
): LiveTurn[] {
	const asking = state.active.flatMap((parent) =>
		parent.groupId === groupId
			? parent.stream.blocks.flatMap((b) => {
					const askDevId =
						b.kind === "tool" && b.ask && toolRunning(b)
							? askedDevId(b.ask, devs)
							: null;
					return askDevId ? [{ parent, askDevId }] : [];
				})
			: [],
	);
	return state.active.filter(
		(t) =>
			t.groupId === groupId &&
			!t.parentTurnId &&
			!asking.some(
				({ parent, askDevId }) =>
					parent !== t && isNestedIn(t, parent, askDevId),
			),
	);
}
