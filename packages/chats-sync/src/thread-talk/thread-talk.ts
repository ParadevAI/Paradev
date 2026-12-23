import {
	type ChatState,
	inThread,
	parseTaskCommand,
	threadView,
	withThread,
} from "@superset/chats-core";
import type { StartedThread, SyncSignal } from "../api-types/api-types.ts";
import {
	type ChatDispatch,
	createChatDispatch,
} from "../chat-actions/chat-actions.ts";
import { createFileSends, type FileSends } from "../file-sends/file-sends.ts";
import { toMessage, toThread } from "../from-api/from-api.ts";
import { createMessageHistory } from "../message-history/message-history.ts";
import { isLocalId, newClientId } from "../optimistic/optimistic.ts";
import type { SyncApi } from "../sync-api/sync-api.ts";
import type { ThreadsApi } from "../thread-sync/thread-sync.ts";
import {
	createTypingReporter,
	createTypingWatch,
	type TypingReporter,
	type TypingWatch,
} from "../typing/typing.ts";

/** The id of a thread that nobody wrote in yet: the server makes the thread with its first message. */
export const newThreadId = newClientId;
export const isNewThread = isLocalId;

/** A `/task` makes its task in the main conversation, wherever it is written. */
export const isTaskCommand = (text: string, now = new Date()) =>
	parseTaskCommand(text, now) !== null;

/** What a person does in one thread, as they do it in a chat's main conversation. */
export interface ThreadTalk {
	dispatch: ChatDispatch;
	files: FileSends;
	typing: { watch: TypingWatch; reporter: TypingReporter };
	loadOlder: () => Promise<void>;
}

interface Deps {
	api: SyncApi & ThreadsApi;
	/** The main conversation's own, which also sends a failed message there again. */
	dispatchInMain: ChatDispatch;
	getState: () => ChatState | null;
	update: (change: (state: ChatState) => ChatState) => void;
	subscribe: (listener: (signal: SyncSignal) => void) => () => void;
	fail: (title: string, error: unknown) => void;
	notify: (title: string, description: string) => void;
	/** The server made the thread that `newId` stood for. */
	onStarted: (newId: string, threadId: string) => void;
	now?: () => Date;
	sendRetryDelaysMs?: number[];
}

/** Holds a thread's messages from now on, so that one sent before they are loaded is not lost. */
const held = (state: ChatState, threadId: string): ChatState =>
	state.threadMessages?.[threadId]
		? state
		: {
				...state,
				threadMessages: {
					...state.threadMessages,
					[threadId]: {
						messages: [],
						older: { hasMore: false, loading: false },
						stale: true,
					},
				},
			};

/**
 * Puts the thread the server made in place of the new one. Its messages count as stale: a Dev may have answered before
 * the app knew the thread.
 */
export function withStartedThread(
	state: ChatState,
	newId: string,
	{ thread, message }: StartedThread,
): ChatState {
	const { [newId]: started, ...others } = state.threadMessages ?? {};
	const known = state.threads?.find(({ id }) => id === thread.id);
	return {
		...withThread(state, known ?? toThread(thread)),
		threadMessages: {
			...others,
			[thread.id]: {
				messages: [
					toMessage(message),
					...(started?.messages ?? []).filter(
						({ id }) => id !== message.clientId,
					),
				],
				older: { hasMore: false, loading: false },
				stale: true,
			},
		},
	};
}

function createThreadTalk(
	{ api, dispatchInMain, onStarted, ...deps }: Deps,
	chatId: string,
	firstId: string,
): ThreadTalk {
	let id = firstId;
	let starting: Promise<StartedThread> | null = null;
	const getState = () => {
		const state = deps.getState();
		return state && threadView(state, id, chatId);
	};
	const update: Deps["update"] = (change) =>
		deps.update((state) => inThread(held(state, id), id, change, chatId));

	/** Resolves to the thread to write in; the first message of a new thread makes it. */
	async function made(first?: {
		text: string;
		clientId: string;
	}): Promise<StartedThread | null> {
		if (!isNewThread(id)) return null;
		if (starting) {
			await starting;
			return null;
		}
		if (!first) throw new Error("A thread starts with a message");
		starting = api.startThread(chatId, first);
		try {
			const started = await starting;
			const newId = id;
			deps.update((state) => withStartedThread(state, newId, started));
			id = started.thread.id;
			onStarted(newId, id);
			return started;
		} finally {
			starting = null;
		}
	}

	const talk: SyncApi = {
		...api,
		sendMessage: async (groupId, body) => {
			const started = await made(body);
			return started
				? {
						message: started.message,
						task: null,
						ambiguousMentions: started.ambiguousMentions,
					}
				: api.inThread(id).sendMessage(groupId, body);
		},
		finishFileUpload: async (groupId, body) => {
			await made();
			return api.inThread(id).finishFileUpload(groupId, body);
		},
		olderMessages: (_groupId, beforeId, limit) =>
			api.threadMessages(id, { beforeId, limit }),
	};
	const subscribe: Deps["subscribe"] = (listener) =>
		deps.subscribe((signal) => {
			if (
				signal.type === "event" &&
				signal.event.type === "thread.event" &&
				signal.event.threadId === id
			)
				listener({ ...signal, event: signal.event.event });
		});
	const here = createChatDispatch({ ...deps, api: talk, getState, update });
	return {
		dispatch: (action) =>
			action.type === "send" && isTaskCommand(action.text, deps.now?.())
				? dispatchInMain({ ...action, replyToId: undefined })
				: here(action),
		files: createFileSends({ api: talk, update, now: deps.now }),
		typing: {
			watch: createTypingWatch({ subscribe }),
			reporter: createTypingReporter({
				send: (groupId, typing) =>
					isNewThread(id)
						? Promise.resolve()
						: api.inThread(id).reportTyping(groupId, typing),
			}),
		},
		loadOlder: () =>
			createMessageHistory({ api: talk, getState, update }).loadOlderMessages(
				chatId,
			),
	};
}

/** The talk of each thread, kept for as long as the app runs: a message that failed to send there can be sent again. */
export function createThreadTalks(deps: Deps) {
	const talks = new Map<string, ThreadTalk>();
	return {
		of(chatId: string, threadId: string): ThreadTalk {
			const known = talks.get(threadId);
			if (known) return known;
			const talk = createThreadTalk(
				{
					...deps,
					onStarted: (newId, startedId) => {
						talks.set(startedId, talk);
						deps.onStarted(newId, startedId);
					},
				},
				chatId,
				threadId,
			);
			talks.set(threadId, talk);
			return talk;
		},
	};
}

export type ThreadTalks = ReturnType<typeof createThreadTalks>;
