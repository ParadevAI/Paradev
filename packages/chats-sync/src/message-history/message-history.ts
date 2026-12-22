import {
	type App,
	type ChatState,
	type Message,
	type MessageLoad,
	messageLoadOf,
	messagesOf,
	type OlderMessages,
	type Task,
} from "@superset/chats-core";
import type {
	ApiMessagePage,
	RealtimeEvent,
	SyncSignal,
} from "../api-types/api-types.ts";
import { replayEvents } from "../apply-event/apply-event.ts";
import { toApp, toMessage, toTask } from "../from-api/from-api.ts";
import { retryOnNetworkError } from "../http/http.ts";
import { isLocalId, rollbackSend } from "../optimistic/optimistic.ts";
import type { SyncApi } from "../sync-api/sync-api.ts";

/** Messages per page of a chat's history, its newest page too. */
export const OLDER_PAGE_SIZE = 50;

const COMPLETE: OlderMessages = { hasMore: false, loading: false };

export const olderMessagesOf = (
	state: ChatState,
	chatId: string,
): OlderMessages => state.olderMessages?.[chatId] ?? COMPLETE;

function setOlderMessages(
	state: ChatState,
	chatId: string,
	older: OlderMessages,
): ChatState {
	return {
		...state,
		olderMessages: { ...state.olderMessages, [chatId]: older },
	};
}

function setMessageLoad(
	state: ChatState,
	chatId: string,
	load: MessageLoad | null,
): ChatState {
	const { [chatId]: _previous, ...others } = state.messageLoads ?? {};
	return {
		...state,
		messageLoads: load ? { ...others, [chatId]: load } : others,
	};
}

const setLoadStatus = (
	state: ChatState,
	chatId: string,
	status: MessageLoad["status"],
): ChatState => {
	const load = messageLoadOf(state, chatId);
	return load ? setMessageLoad(state, chatId, { ...load, status }) : state;
};

/** The chat's oldest message the server has, which the next page goes back from (our unsent ones are the newest). */
const oldestSynced = (state: ChatState, chatId: string) =>
	state.messages.find((m) => m.chatId === chatId && !isLocalId(m.id));

/** Earlier messages first, so a time they share with loaded ones keeps the server's order. */
const byTime = (messages: Message[]) =>
	messages.sort((a, b) => a.at.localeCompare(b.at));

/**
 * Adds the apps and tasks older messages carry as cards that the state lacks (bootstrap sends saved apps and recent
 * tasks only). Those it has stay: realtime events keep them current.
 */
function withCards(state: ChatState, apps: App[], tasks: Task[]): ChatState {
	const knownApps = new Set(state.apps.map((a) => a.id));
	const knownTasks = new Set(state.tasks.map((t) => t.id));
	const newApps = apps.filter((a) => !knownApps.has(a.id));
	const newTasks = tasks.filter((t) => !knownTasks.has(t.id));
	if (newApps.length === 0 && newTasks.length === 0) return state;
	return {
		...state,
		apps: newApps.length
			? [...state.apps, ...newApps].sort((a, b) =>
					a.createdAt.localeCompare(b.createdAt),
				)
			: state.apps,
		tasks: newTasks.length ? [...state.tasks, ...newTasks] : state.tasks,
	};
}

/** The apps and tasks of `from` that `messages` carry as cards. */
function cardsOf(from: ChatState, messages: Message[]) {
	const appIds = new Set(messages.flatMap((m) => (m.appId ? [m.appId] : [])));
	const taskIds = new Set(
		messages.flatMap((m) => (m.taskId ? [m.taskId] : [])),
	);
	return {
		apps: from.apps.filter((a) => appIds.has(a.id)),
		tasks: from.tasks.filter((t) => taskIds.has(t.id)),
	};
}

/**
 * Puts a page of older messages in front of the chat's, with the apps and tasks they carry. The page counts only if
 * the chat still starts at `cursorId` (a re-bootstrap may have replaced its history meanwhile); a short page means the
 * chat's first message is here.
 */
export function withOlderPage(
	state: ChatState,
	chatId: string,
	cursorId: string,
	page: ApiMessagePage,
	limit: number,
): ChatState {
	if (oldestSynced(state, chatId)?.id !== cursorId)
		return setOlderMessages(state, chatId, {
			...olderMessagesOf(state, chatId),
			loading: false,
		});
	const known = new Set(state.messages.map((m) => m.id));
	const older = page.messages.map(toMessage).filter((m) => !known.has(m.id));
	const withPage = withCards(
		{ ...state, messages: byTime([...older, ...state.messages]) },
		page.apps.map(toApp),
		page.tasks.map(toTask),
	);
	return setOlderMessages(withPage, chatId, {
		hasMore: page.messages.length >= limit,
		loading: false,
	});
}

/**
 * Puts a chat's newest page in: the chat then has its messages, up to date. The page is the server's word on the time
 * it covers. Of what was held, unsent messages and ones newer than the page stay, and so does the history before it when
 * the two join up. A page nobody waits for any more (a re-bootstrap came between) is dropped.
 */
export function withNewestPage(
	state: ChatState,
	chatId: string,
	page: ApiMessagePage,
	limit: number,
): ChatState {
	const load = messageLoadOf(state, chatId);
	if (load?.status !== "loading") return state;
	const held = messagesOf(state, chatId);
	const heldById = new Map(held.map((m) => [m.id, m]));
	const newest = page.messages.map(toMessage).map((m) => {
		const localUri = (heldById.get(m.id) ?? heldById.get(m.clientId ?? ""))
			?.localUri;
		return localUri ? { ...m, localUri } : m;
	});
	const first = newest[0];
	const last = newest.at(-1);
	const isWholeChat = page.messages.length < limit;
	const joins =
		!isWholeChat &&
		load.have === "stale" &&
		!!first &&
		heldById.has(first.id) &&
		(!load.gapAt || first.at < load.gapAt);
	const inPage = new Set(newest.map((m) => m.id));
	const synced = held.filter((m) => !isLocalId(m.id));
	const older = joins
		? synced
				.slice(
					0,
					synced.findIndex((m) => m.id === first.id),
				)
				.filter((m) => !inPage.has(m.id))
		: [];
	const newer = synced.filter(
		(m) => !inPage.has(m.id) && (!last || m.at >= last.at),
	);
	const next = newest.reduce(
		(s, m) =>
			m.clientId && heldById.has(m.clientId) ? rollbackSend(s, m.clientId) : s,
		state,
	);
	const kept = next.messages.filter(
		(m) => m.chatId !== chatId || isLocalId(m.id),
	);
	const withPage = withCards(
		{ ...next, messages: byTime([...older, ...newest, ...newer, ...kept]) },
		page.apps.map(toApp),
		page.tasks.map(toTask),
	);
	return setMessageLoad(
		joins
			? withPage
			: setOlderMessages(withPage, chatId, {
					hasMore: !isWholeChat,
					loading: false,
				}),
		chatId,
		null,
	);
}

/**
 * A re-bootstrap brings each chat's latest messages only. Where those still join up with what this client has, the
 * older pages it loaded stay (and so does the reader's place), with the sketches and tasks their cards show; where they
 * don't (more arrived while it was away than a bootstrap holds), the gap would show, so the chat starts again from the
 * fresh messages.
 *
 * A bootstrap with each chat's last message only cannot tell what a loaded chat missed: its messages all stay, marked
 * stale, and its newest page is fetched again when it is on screen.
 */
export function keepOlderMessages(
	local: ChatState,
	fresh: ChatState,
): ChatState {
	const inFresh = new Set(fresh.messages.map((m) => m.id));
	const batchesInFresh = new Set((fresh.triggerBatches ?? []).map((b) => b.id));
	let messages = fresh.messages;
	let olderMessages = fresh.olderMessages;
	let messageLoads = fresh.messageLoads;
	const keptOlder: Message[] = [];
	let triggerBatches = fresh.triggerBatches;
	for (const chat of fresh.chats) {
		if (!olderMessagesOf(fresh, chat.id).hasMore) continue;
		const freshOldest = oldestSynced(fresh, chat.id);
		if (!freshOldest) continue;
		const hasLastOnly = !!messageLoadOf(fresh, chat.id);
		const localLoad = messageLoadOf(local, chat.id);
		if (hasLastOnly && localLoad?.have === "last") continue;
		const kept = local.messages.findIndex((m) => m.id === freshOldest.id);
		const hasGap = kept < 0;
		if (hasGap && !hasLastOnly) continue;
		const older = (
			hasGap
				? local.messages.filter((m) => m.at <= freshOldest.at)
				: local.messages.slice(0, kept)
		).filter(
			(m) => m.chatId === chat.id && !inFresh.has(m.id) && !isLocalId(m.id),
		);
		if (older.length === 0 && (hasGap || !hasLastOnly)) continue;
		if (hasLastOnly) {
			const gapAt = localLoad?.gapAt ?? (hasGap ? freshOldest.at : undefined);
			messageLoads = {
				...messageLoads,
				[chat.id]: {
					have: "stale",
					status: "idle",
					...(gapAt ? { gapAt } : {}),
				},
			};
		}
		keptOlder.push(...older);
		messages = [...older, ...messages];
		olderMessages = {
			...olderMessages,
			[chat.id]: olderMessagesOf(local, chat.id),
		};
		// The bootstrap sends batches only from its oldest message on; the kept history keeps the ones between its own.
		const olderBatches = (local.triggerBatches ?? []).filter(
			(b) =>
				b.chatId === chat.id &&
				b.at < freshOldest.at &&
				!batchesInFresh.has(b.id),
		);
		if (olderBatches.length)
			triggerBatches = [...olderBatches, ...(triggerBatches ?? [])].sort(
				(a, b) => a.at.localeCompare(b.at),
			);
	}
	if (messages === fresh.messages) return fresh;
	const cards = cardsOf(local, keptOlder);
	// Such a bootstrap still brings every open task: an open one it lacks was deleted.
	const keptTasks = fresh.messageLoads
		? cards.tasks.filter((t) => t.status === "done")
		: cards.tasks;
	return withCards(
		{
			...fresh,
			messages: byTime(messages),
			olderMessages,
			...(messageLoads ? { messageLoads } : {}),
			...(triggerBatches ? { triggerBatches } : {}),
		},
		cards.apps,
		keptTasks,
	);
}

interface Deps {
	api: Pick<SyncApi, "olderMessages" | "newestMessages">;
	getState: () => ChatState | null;
	update: (change: (s: ChatState) => ChatState) => void;
	/** Waits before each repeat of a newest page that got no answer (`QUIET_RETRY_DELAYS_MS` by default). */
	retryDelaysMs?: number[];
}

/** An event that changes what a page of messages holds. */
const isMessageEvent = ({ type }: RealtimeEvent) =>
	type.startsWith("message.") ||
	type.startsWith("question.") ||
	type.startsWith("task.");

/**
 * Loads a chat's messages from the server: its newest page when it opens, then older ones, one page at a time per chat.
 * A failed older page just stops the spinner: the next scroll toward the top asks again.
 */
export function createMessageHistory({
	api,
	getState,
	update,
	retryDelaysMs,
}: Deps) {
	/** The events heard while each chat's newest page is on its way, which the page may be from before. */
	const loads = new Map<string, RealtimeEvent[]>();

	/** Fetches the newest page of a chat whose messages are to be loaded or caught up; does nothing for any other. */
	async function loadMessages(chatId: string) {
		const state = getState();
		const load = state && messageLoadOf(state, chatId);
		if (!load || (load.status === "loading" && loads.has(chatId))) return;
		const heard: RealtimeEvent[] = [];
		loads.set(chatId, heard);
		const isCurrent = () => loads.get(chatId) === heard;
		update((s) => setLoadStatus(s, chatId, "loading"));
		try {
			const page = await retryOnNetworkError(
				() => api.newestMessages(chatId, OLDER_PAGE_SIZE),
				retryDelaysMs,
			);
			if (!isCurrent()) return;
			loads.delete(chatId);
			update((s) =>
				replayEvents(withNewestPage(s, chatId, page, OLDER_PAGE_SIZE), heard),
			);
		} catch {
			if (!isCurrent()) return;
			loads.delete(chatId);
			update((s) => setLoadStatus(s, chatId, "failed"));
		}
	}

	return {
		loadMessages,
		/** Every sync signal goes here, after the state has it. */
		heard(signal: SyncSignal) {
			if (signal.type !== "event") return;
			const { event } = signal;
			if (isMessageEvent(event))
				for (const heard of loads.values()) heard.push(event);
			if (event.type !== "message.deleted") return;
			// The chat list may have shown the deleted message, or counted it: only the server knows the one before it.
			const state = getState();
			if (state && messageLoadOf(state, event.groupId)?.have === "last")
				void loadMessages(event.groupId);
		},
		async loadOlderMessages(chatId: string) {
			const state = getState();
			if (
				!state ||
				messageLoadOf(state, chatId)?.have === "last" ||
				olderMessagesOf(state, chatId).loading ||
				!olderMessagesOf(state, chatId).hasMore
			)
				return;
			const cursor = oldestSynced(state, chatId);
			if (!cursor) return;
			update((s) =>
				setOlderMessages(s, chatId, { hasMore: true, loading: true }),
			);
			try {
				const page = await api.olderMessages(
					chatId,
					cursor.id,
					OLDER_PAGE_SIZE,
				);
				update((s) =>
					withOlderPage(s, chatId, cursor.id, page, OLDER_PAGE_SIZE),
				);
			} catch {
				update((s) =>
					setOlderMessages(s, chatId, {
						...olderMessagesOf(s, chatId),
						loading: false,
					}),
				);
			}
		},
	};
}

export type MessageHistory = ReturnType<typeof createMessageHistory>;
