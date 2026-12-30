import {
	type ChatState,
	findThread,
	type OlderThreads,
	type Task,
	type Thread,
	threadOfTask,
	threadView,
	withoutThreads,
	withThread,
	withThreadFields,
} from "@superset/chats-core";
import type {
	ApiMessagePage,
	ApiThread,
	ApiThreadPage,
	ApiThreadRead,
	RealtimeEvent,
	StartedThread,
	SyncSignal,
} from "../api-types/api-types.ts";
import { applyEvent, unreadAfter } from "../apply-event/apply-event.ts";
import {
	oldestThread,
	toApp,
	toMessage,
	toTask,
	toThread,
} from "../from-api/from-api.ts";
import { ApiError } from "../http/http.ts";
import { withCards } from "../message-history/message-history.ts";
import { isLocalId } from "../optimistic/optimistic.ts";
import type { SyncApi } from "../sync-api/sync-api.ts";

export const THREAD_PAGE_SIZE = 30;
export const THREAD_MESSAGES_PAGE_SIZE = 50;
/** A thread this client does not hold is often heard of in a few events at once: they are one request. */
const REFRESH_DELAY_MS = 400;
const READ_DELAY_MS = 1000;

export type ApiThreadMessages = ApiMessagePage & { hasOlder: boolean };

/** The server's side of threads. `inThread` gives the calls of a chat's conversation, for one of its threads. */
export interface ThreadsApi {
	threads: (
		groupId: string,
		page: { before?: { at: string; id: string }; limit: number },
	) => Promise<ApiThreadPage>;
	thread: (threadId: string) => Promise<ApiThread>;
	/** A task's thread, made when there is none. */
	threadOfTask: (groupId: string, taskId: string) => Promise<ApiThread>;
	threadMessages: (
		threadId: string,
		page: { beforeId?: string; limit: number },
	) => Promise<ApiThreadMessages>;
	startThread: (
		groupId: string,
		body: { text: string; clientId: string },
	) => Promise<StartedThread>;
	markThreadRead: (threadId: string, messageId: string) => Promise<unknown>;
	inThread: (
		threadId: string,
	) => Pick<SyncApi, "sendMessage" | "reportTyping" | "finishFileUpload">;
}

/**
 * A thread's latest messages in place of what was held of it. Older pages stay where the two still join up, and so do
 * messages on their way to the server.
 */
export function withThreadPage(
	state: ChatState,
	thread: Thread,
	page: ApiThreadMessages,
): ChatState {
	const fresh = page.messages.map(toMessage);
	const known = new Set(fresh.flatMap((m) => [m.id, m.clientId ?? m.id]));
	const held = state.threadMessages?.[thread.id];
	const joinsAt =
		held?.messages.findIndex(({ id }) => id === fresh[0]?.id) ?? -1;
	const older = joinsAt > 0 ? (held?.messages.slice(0, joinsAt) ?? []) : [];
	const pending = (held?.messages ?? []).filter(
		({ id }) => isLocalId(id) && !known.has(id),
	);
	return withCards(
		{
			...withThread(state, thread),
			threadMessages: {
				...state.threadMessages,
				[thread.id]: {
					messages: [
						...older.filter(({ id }) => !isLocalId(id)),
						...fresh,
						...pending,
					],
					older:
						held && older.length > 0
							? { ...held.older, loading: false }
							: { hasMore: page.hasOlder, loading: false },
				},
			},
		},
		page.apps.map(toApp),
		page.tasks.map(toTask),
	);
}

const setOlderThreads = (
	state: ChatState,
	chatId: string,
	older: OlderThreads,
): ChatState => ({
	...state,
	olderThreads: { ...state.olderThreads, [chatId]: older },
});

/** What came in a thread while a request for it was on its way, and a read of it that the answer may not count. */
interface Heard {
	threadId: string;
	events: RealtimeEvent[];
	read?: ApiThreadRead;
}

interface Deps {
	api: Pick<
		ThreadsApi,
		"threads" | "thread" | "threadOfTask" | "threadMessages" | "markThreadRead"
	>;
	getState: () => ChatState | null;
	update: (change: (state: ChatState) => ChatState) => void;
	/** A thread as the server just gave it, for the live view of its turns. */
	onThread: (thread: ApiThread, requestedAt: number) => void;
	refreshDelayMs?: number;
	readDelayMs?: number;
}

/**
 * Keeps threads in step with the server. Events change the threads held; one that is not held yet is asked for when
 * something happens in it.
 */
export function createThreadSync({
	api,
	getState,
	update,
	onThread,
	refreshDelayMs = REFRESH_DELAY_MS,
	readDelayMs = READ_DELAY_MS,
}: Deps) {
	const opening = new Map<string, Promise<void>>();
	const paging = new Map<string, Promise<void>>();
	const refreshes = new Map<string, ReturnType<typeof setTimeout>>();
	/** When something last came in each thread since the last bootstrap. */
	const heardAt = new Map<string, number>();
	const heard = new Map<object, Heard>();
	let viewed: { threadIds: string[]; active: boolean } = {
		threadIds: [],
		active: false,
	};
	const marked = new Map<string, string>();
	/** The reads that the server has not confirmed. */
	const reading = new Map<string, ApiThreadRead>();
	let readTimer: ReturnType<typeof setTimeout> | null = null;

	async function listening<T>(threadId: string, ask: () => Promise<T>) {
		const request = {};
		const entry: Heard = {
			threadId,
			events: [],
			read: reading.get(threadId),
		};
		heard.set(request, entry);
		try {
			const answer = await ask();
			const { events, read } = entry;
			const replay = (state: ChatState) =>
				[
					...events,
					...(read ? [{ type: "thread.read" as const, read }] : []),
				].reduce(applyEvent, state);
			return { answer, events, replay };
		} catch (error) {
			if (error instanceof ApiError && error.status === 404)
				update((state) => withoutThreads(state, ({ id }) => id === threadId));
			throw error;
		} finally {
			heard.delete(request);
		}
	}

	async function load(threadId: string) {
		const requestedAt = Date.now();
		const { answer, events, replay } = await listening(threadId, () =>
			Promise.all([
				api.thread(threadId),
				api.threadMessages(threadId, { limit: THREAD_MESSAGES_PAGE_SIZE }),
			]),
		);
		const [thread, page] = answer;
		update((state) => replay(withThreadPage(state, toThread(thread), page)));
		if (events.length > 0) schedule(threadId);
		else onThread(thread, requestedAt);
	}

	async function refresh(threadId: string) {
		const requestedAt = Date.now();
		const { answer, events, replay } = await listening(threadId, () =>
			api.thread(threadId),
		);
		update((state) => replay(withThread(state, toThread(answer))));
		if (events.length > 0) schedule(threadId);
		else onThread(answer, requestedAt);
	}

	function schedule(threadId: string) {
		if (refreshes.has(threadId)) return;
		refreshes.set(
			threadId,
			setTimeout(() => {
				refreshes.delete(threadId);
				refresh(threadId).catch(() => {});
			}, refreshDelayMs),
		);
	}

	async function page(chatId: string, older: OlderThreads) {
		/** A bootstrap in between has its own place to go back from, which stays. */
		const paged = (state: ChatState, next: OlderThreads) =>
			setOlderThreads(
				state,
				chatId,
				state.olderThreads?.[chatId]?.before?.id === older.before?.id
					? next
					: { hasMore: true, ...state.olderThreads?.[chatId], loading: false },
			);
		update((state) =>
			setOlderThreads(state, chatId, {
				hasMore: true,
				before: older.before,
				loading: true,
			}),
		);
		try {
			const { threads, hasMore } = await api.threads(chatId, {
				...(older.before ? { before: older.before } : {}),
				limit: THREAD_PAGE_SIZE,
			});
			update((state) =>
				paged(
					threads
						.map(toThread)
						.filter(({ id, lastActiveAt }) => {
							const held = findThread(state, id);
							return !held || held.lastActiveAt < lastActiveAt;
						})
						.reduce(withThread, state),
					{
						hasMore: hasMore && threads.length > 0,
						loading: false,
						before: oldestThread(threads) ?? older.before,
					},
				),
			);
		} catch (error) {
			update((state) =>
				paged(state, { ...older, loading: false, failed: true }),
			);
			throw error;
		}
	}

	/** Loads the page of a chat's threads before those loaded; rejects when it cannot. */
	function loadMore(chatId: string): Promise<void> {
		const older = getState()?.olderThreads?.[chatId];
		const running = paging.get(chatId);
		if (running) return running;
		if (!older?.hasMore) return Promise.resolve();
		const request = page(chatId, older).finally(() => paging.delete(chatId));
		paging.set(chatId, request);
		return request;
	}

	function markRead() {
		readTimer = null;
		const state = getState();
		if (!state || !viewed.active) return;
		for (const threadId of viewed.threadIds) {
			const newest = threadView(state, threadId)
				.messages.filter(({ id }) => !isLocalId(id))
				.at(-1);
			if (!newest) continue;
			update((current) =>
				withThreadFields(current, threadId, (thread) =>
					thread.unread === 0 ? thread : { ...thread, unread: 0, mentions: 0 },
				),
			);
			if (marked.get(threadId) === newest.id) continue;
			marked.set(threadId, newest.id);
			const read = {
				groupId: newest.chatId,
				threadId,
				messageId: newest.id,
				messageAt: newest.at,
			};
			reading.set(threadId, read);
			for (const entry of heard.values())
				if (entry.threadId === threadId) entry.read = read;
			api
				.markThreadRead(threadId, newest.id)
				.catch(() => {
					marked.delete(threadId);
				})
				.finally(() => {
					if (reading.get(threadId) === read) reading.delete(threadId);
				});
		}
	}

	return {
		/** Loads a thread and its latest messages; rejects when it cannot. */
		open(threadId: string): Promise<void> {
			const running = opening.get(threadId);
			if (running) return running;
			const request = load(threadId).finally(() => opening.delete(threadId));
			opening.set(threadId, request);
			return request;
		},
		/** Loads a thread without its messages; rejects when it cannot. */
		look: refresh,
		loadMore,
		/** The id of a task's thread, made when there is none; rejects when it cannot. */
		async openOfTask(task: Pick<Task, "id" | "chatId">) {
			const state = getState();
			const held = state && threadOfTask(state, task.id);
			if (held) return held.id;
			const thread = await api.threadOfTask(task.chatId, task.id);
			update((current) =>
				findThread(current, thread.id)
					? current
					: withThread(current, toThread(thread)),
			);
			return thread.id;
		},
		signal(signal: SyncSignal) {
			if (signal.type === "bootstrapped") {
				// The snapshot may or may not count what came while it was read.
				for (const [threadId, at] of heardAt)
					if (at >= signal.requestedAt) schedule(threadId);
				heardAt.clear();
			}
			if (signal.type !== "event" || !getState()?.threads) return;
			const { event } = signal;
			if (
				event.type !== "thread.event" &&
				event.type !== "thread.renamed" &&
				event.type !== "thread.read" &&
				event.type !== "thread.followed"
			)
				return;
			const { threadId } = "read" in event ? event.read : event;
			for (const entry of heard.values())
				if (entry.threadId === threadId) entry.events.push(event);
			const state = getState();
			if (!state || event.type === "thread.renamed") return;
			const thread = findThread(state, threadId);
			if (event.type === "thread.event") heardAt.set(threadId, signal.at);
			// A read can come before its `thread.created`, which does not say that the person follows the thread.
			if (
				!thread ||
				("read" in event
					? unreadAfter(state, event.read) === null
					: event.event.type === "message.deleted" && thread.unread > 0)
			)
				schedule(threadId);
		},
		/** The threads on screen, which are read while the person uses the app. */
		view(next: { threadIds: string[]; active: boolean }) {
			viewed = next;
			this.changed();
		},
		/** The state changed: the threads on screen are read again shortly after. */
		changed() {
			if (readTimer || !viewed.active || viewed.threadIds.length === 0) return;
			readTimer = setTimeout(markRead, readDelayMs);
		},
		stop() {
			for (const timer of refreshes.values()) clearTimeout(timer);
			refreshes.clear();
			if (readTimer) clearTimeout(readTimer);
			readTimer = null;
			viewed = { threadIds: [], active: false };
		},
	};
}

export type ThreadSync = ReturnType<typeof createThreadSync>;
