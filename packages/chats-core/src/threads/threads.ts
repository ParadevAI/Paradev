import type { ChatState, OlderMessages } from "../chat-state/chat-state.ts";
import { directDev } from "../devs/devs.ts";
import { lastMatch } from "../last-match/last-match.ts";
import type { Dev, Message, MessageEvent } from "../model/model.ts";

/** A conversation beside a chat's main one: one a person or a Dev started, a task's, or a trigger's. */
export interface Thread {
	id: string;
	chatId: string;
	/** Null for a task's thread, which goes by the task's title. */
	title: string | null;
	taskId: string | null;
	automationId: string | null;
	/** The event that opened it. */
	automationRunId: string | null;
	/** The Dev that answers without a mention; null in a task's thread, where the task's Dev does. */
	devId: string | null;
	createdBy: string | null;
	createdByDevId: string | null;
	lastActiveAt: string;
	createdAt: string;
	/** The Devs' turns that wait or run in it now. */
	turns: { turnId: string; devId: string; status: "queued" | "running" }[];
	/** The questions in it that nobody answered or wrote about yet, also past their time, and whom each is for; null is anyone. */
	questions: { id: string; forUserId: string | null }[];
	/** The viewer read or wrote in it before, so that its new messages count as unread for them. */
	followed: boolean;
	unread: number;
	/** How many of the unread messages mention the viewer, of those this client heard: the server does not say. */
	mentions?: number;
}

/** What this client holds of a thread's messages, oldest first. */
export interface ThreadMessages {
	messages: Message[];
	older: OlderMessages;
	/** The client may have missed what came since: they are loaded again when someone looks. */
	stale?: true;
}

export interface OlderThreads extends OlderMessages {
	/** The oldest thread of the pages loaded, which the next page goes back from. A thread opened by itself is no page. */
	before?: ThreadCursor;
	failed?: true;
}

export interface ThreadCursor {
	at: string;
	id: string;
}

/** `needsYou`: an open question for the viewer or for anyone. `waiting`: its turns are all queued. */
export type ThreadStatus = "needsYou" | "running" | "waiting" | "done";

export const THREAD_STATUSES: readonly ThreadStatus[] = [
	"needsYou",
	"running",
	"waiting",
	"done",
];

const newestFirst = (a: Thread, b: Thread) =>
	b.lastActiveAt.localeCompare(a.lastActiveAt) || b.id.localeCompare(a.id);

/** A chat's loaded threads, the one used last first. */
export const threadsOf = (state: ChatState, chatId: string): Thread[] =>
	(state.threads ?? [])
		.filter((thread) => thread.chatId === chatId)
		.sort(newestFirst);

export const findThread = (
	state: ChatState,
	threadId: string,
): Thread | undefined =>
	state.threads?.find((thread) => thread.id === threadId);

export function threadStatus(
	state: Pick<ChatState, "meId">,
	thread: Pick<Thread, "turns" | "questions">,
): ThreadStatus {
	if (
		thread.questions.some(
			({ forUserId }) => forUserId === null || forUserId === state.meId,
		)
	)
		return "needsYou";
	if (thread.turns.some(({ status }) => status === "running")) return "running";
	return thread.turns.length > 0 ? "waiting" : "done";
}

export const threadOfTask = (
	state: ChatState,
	taskId: string,
): Thread | undefined =>
	state.threads?.find((thread) => thread.taskId === taskId);

/** The Dev that answers in a thread without a mention: in a 1:1 always its Dev. */
export function threadDevId(
	state: ChatState,
	thread: Pick<Thread, "chatId" | "taskId" | "devId">,
): string | null {
	const chat = state.chats.find(({ id }) => id === thread.chatId);
	const direct = chat && directDev(state, chat);
	if (direct) return direct.id;
	if (!thread.taskId) return thread.devId;
	return (
		state.tasks.find((task) => task.id === thread.taskId)?.assigneeDevId ?? null
	);
}

/** The Devs a thread is with: those at work or next in it, else the one that answers there, else the last that wrote there. */
export function threadDevs(state: ChatState, thread: Thread): Dev[] {
	const last = lastMatch(
		state.threadMessages?.[thread.id]?.messages ?? [],
		({ authorDevId }) => authorDevId,
	)?.authorDevId;
	const fallback = threadDevId(state, thread) ?? last;
	const ids =
		thread.turns.length > 0
			? thread.turns.map(({ devId }) => devId)
			: fallback
				? [fallback]
				: [];
	return [...new Set(ids)].flatMap((id) => state.devs[id] ?? []);
}

/** A thread's name; null when nothing names it: its first message was deleted, or this client does not hold its task. */
export const threadTitle = (state: ChatState, thread: Thread): string | null =>
	thread.taskId
		? (state.tasks.find((task) => task.id === thread.taskId)?.title ?? null)
		: thread.title || null;

/** The thread that the event in a chat's message went to, as far as this client can tell. */
export const threadIdOfMessage = (
	state: ChatState,
	{
		threadId,
		event,
		automationRunId,
	}: Pick<Message, "threadId" | "event" | "automationRunId">,
): string | null =>
	threadId ??
	event?.threadId ??
	((automationRunId &&
		state.threads?.find((thread) => thread.automationRunId === automationRunId)
			?.id) ||
		null);

/** The event that opened a trigger's thread, when this client holds its message. */
export function openingEvent(
	state: ChatState,
	thread: Thread,
): MessageEvent | null {
	if (!thread.automationRunId) return null;
	const opens = (message: Message) =>
		message.automationRunId === thread.automationRunId;
	return (
		(
			state.threadEvents?.find(opens) ??
			state.messages.find(opens) ??
			state.threadMessages?.[thread.id]?.messages.find(opens)
		)?.event ?? null
	);
}

const NOTHING_OLDER: OlderMessages = { hasMore: false, loading: false };

/** A thread as a chat whose only messages are the thread's: what reads or changes a chat's conversation then works on a thread's. */
export function threadView(
	state: ChatState,
	threadId: string,
	chatId = findThread(state, threadId)?.chatId,
): ChatState {
	const held = state.threadMessages?.[threadId];
	return {
		...state,
		messages: held?.messages ?? [],
		olderMessages: chatId ? { [chatId]: held?.older ?? NOTHING_OLDER } : {},
		reads: [],
		triggerBatches: [],
		threadEvents: [],
	};
}

/**
 * Applies a chat's change to a thread: its messages change, the chat's own stay. A thread whose messages this client
 * does not hold gets only the rest of the change, such as a new task.
 */
export function inThread(
	state: ChatState,
	threadId: string,
	change: (view: ChatState) => ChatState,
	chatId = findThread(state, threadId)?.chatId,
): ChatState {
	const view = threadView(state, threadId, chatId);
	const next = change(view);
	if (next === view) return state;
	const held = state.threadMessages?.[threadId];
	return {
		...next,
		messages: state.messages,
		olderMessages: state.olderMessages,
		reads: state.reads,
		triggerBatches: state.triggerBatches,
		threadEvents: state.threadEvents,
		...(held
			? {
					threadMessages: {
						...state.threadMessages,
						[threadId]: {
							...held,
							messages: next.messages,
							older: (chatId && next.olderMessages?.[chatId]) || held.older,
						},
					},
				}
			: {}),
	};
}

/** Each new message calls the viewer: they follow the thread, and no trigger's event opened it. In the others only a mention does. */
export const callsForEach = ({
	followed,
	automationRunId,
}: Pick<Thread, "followed" | "automationRunId">) =>
	followed && !automationRunId;

/** A newer copy of a thread, with the mentions counted on the one held as far as they can still be unread. */
export function keepMentions(held: Thread | undefined, thread: Thread): Thread {
	const counted = Math.max(held?.mentions ?? 0, thread.mentions ?? 0);
	if (counted === 0) return thread;
	return thread.followed
		? { ...thread, mentions: Math.min(counted, thread.unread) }
		: { ...thread, mentions: counted, unread: counted };
}

/** Adds a thread or puts this copy in place of the one held. */
export function withThread(state: ChatState, thread: Thread): ChatState {
	if (!state.chats.some((chat) => chat.id === thread.chatId)) return state;
	return {
		...state,
		threads: [
			...(state.threads ?? []).filter(({ id }) => id !== thread.id),
			keepMentions(findThread(state, thread.id), thread),
		],
	};
}

export function withThreadFields(
	state: ChatState,
	threadId: string,
	change: (thread: Thread) => Thread,
): ChatState {
	const thread = findThread(state, threadId);
	const next = thread && change(thread);
	if (!next || next === thread) return state;
	return {
		...state,
		threads: state.threads?.map((entry) => (entry === thread ? next : entry)),
	};
}

export function withoutThreads(
	state: ChatState,
	gone: (thread: Thread) => boolean,
): ChatState {
	const ids = new Set((state.threads ?? []).filter(gone).map(({ id }) => id));
	if (ids.size === 0) return state;
	return {
		...state,
		threads: state.threads?.filter(({ id }) => !ids.has(id)),
		threadMessages: Object.fromEntries(
			Object.entries(state.threadMessages ?? {}).filter(([id]) => !ids.has(id)),
		),
	};
}
