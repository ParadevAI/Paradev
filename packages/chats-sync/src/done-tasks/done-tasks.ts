import {
	ALL_DONE_TASKS,
	type ChatState,
	type DoneTaskCursor,
	type DoneTaskList,
	type Task,
} from "@superset/chats-core";
import type {
	ApiDoneTaskPage,
	RealtimeEvent,
	SyncSignal,
} from "../api-types/api-types.ts";
import { replayEvents } from "../apply-event/apply-event.ts";
import { toTask } from "../from-api/from-api.ts";
import { retryOnNetworkError } from "../http/http.ts";
import { isLocalId } from "../optimistic/optimistic.ts";

/** Done tasks per page of a list. */
export const DONE_TASKS_PAGE_SIZE = 50;

function setList(
	state: ChatState,
	listId: string,
	list: DoneTaskList,
): ChatState {
	if (!state.doneTasks) return state;
	return {
		...state,
		doneTasks: {
			...state.doneTasks,
			lists: { ...state.doneTasks.lists, [listId]: list },
		},
	};
}

/**
 * Adds the fetched tasks that the state lacks. Those it has stay, as realtime events keep them current, save the ones a
 * reconnect left unconfirmed: the server's copy takes their place.
 */
export function withFetchedTasks(state: ChatState, fetched: Task[]): ChatState {
	const unconfirmed = new Set(state.doneTasks?.unconfirmed);
	const confirmed = new Set(
		state.tasks.filter((t) => !unconfirmed.has(t.id)).map((t) => t.id),
	);
	const incoming = fetched.filter((t) => !confirmed.has(t.id));
	if (incoming.length === 0) return state;
	const incomingIds = new Set(incoming.map((t) => t.id));
	return {
		...state,
		tasks: [...state.tasks.filter((t) => !incomingIds.has(t.id)), ...incoming],
		...(state.doneTasks
			? {
					doneTasks: {
						...state.doneTasks,
						unconfirmed: state.doneTasks.unconfirmed.filter(
							(id) => !incomingIds.has(id),
						),
					},
				}
			: {}),
	};
}

/**
 * Puts a page of done tasks in its list. An unconfirmed task that belongs on the page but is not there was deleted. A
 * page nobody waits for any more (a re-bootstrap came between) is dropped.
 */
export function withDoneTaskPage(
	state: ChatState,
	listId: string,
	{ tasks, nextCursor }: ApiDoneTaskPage,
): ChatState {
	if (state.doneTasks?.lists[listId]?.status !== "loading") return state;
	const chatIds = new Set(state.chats.map((c) => c.id));
	const next = withFetchedTasks(
		state,
		tasks.map(toTask).filter((t) => chatIds.has(t.chatId)),
	);
	const unconfirmed = new Set(next.doneTasks?.unconfirmed);
	const isGone = (t: Task) =>
		unconfirmed.has(t.id) &&
		t.status === "done" &&
		(listId === ALL_DONE_TASKS || t.chatId === listId) &&
		(!nextCursor || (!!t.completedAt && t.completedAt > nextCursor.at));
	return setList(
		{ ...next, tasks: next.tasks.filter((t) => !isGone(t)) },
		listId,
		{ status: "idle", next: nextCursor },
	);
}

/**
 * A re-bootstrap without the done tasks: the ones held stay until their lists are fetched again, as message cards show
 * them. An open task it lacks was done meanwhile, or deleted: it stays as done until then too.
 */
export function keepDoneTasks(local: ChatState, fresh: ChatState): ChatState {
	if (!fresh.doneTasks) return fresh;
	const chatIds = new Set(fresh.chats.map((c) => c.id));
	const freshIds = new Set(fresh.tasks.map((t) => t.id));
	const kept = local.tasks
		.filter(
			(t) => !freshIds.has(t.id) && !isLocalId(t.id) && chatIds.has(t.chatId),
		)
		.map((t): Task => ({ ...t, status: "done" }));
	return {
		...fresh,
		tasks: [...fresh.tasks, ...kept],
		doneTasks: { lists: {}, unconfirmed: kept.map((t) => t.id) },
	};
}

export interface DoneTasksApi {
	/** A page of one chat's done tasks, or of every chat's when `chatId` is null. */
	doneTasks: (
		chatId: string | null,
		cursor: DoneTaskCursor | null,
		limit: number,
	) => Promise<ApiDoneTaskPage>;
}

interface Deps {
	api: DoneTasksApi;
	getState: () => ChatState | null;
	update: (change: (s: ChatState) => ChatState) => void;
	/** Waits before each repeat of a page that got no answer (`QUIET_RETRY_DELAYS_MS` by default). */
	retryDelaysMs?: number[];
}

/** Loads done tasks from the server when a list shows them, one page at a time per list (a chat id, or `ALL_DONE_TASKS`). */
export function createDoneTaskLists({
	api,
	getState,
	update,
	retryDelaysMs,
}: Deps) {
	/** The task events heard while each list's page is on its way, which the page may be from before. */
	const loads = new Map<string, RealtimeEvent[]>();

	return {
		/** Every sync signal goes here, after the state has it. */
		heard(signal: SyncSignal) {
			if (signal.type !== "event" || !signal.event.type.startsWith("task."))
				return;
			for (const heard of loads.values()) heard.push(signal.event);
		},
		/** Fetches the list's next page, its first one to begin with; does nothing once it has them all. */
		async loadMore(listId: string) {
			const doneTasks = getState()?.doneTasks;
			const list = doneTasks?.lists[listId];
			if (
				!doneTasks ||
				list?.next === null ||
				(list?.status === "loading" && loads.has(listId))
			)
				return;
			const heard: RealtimeEvent[] = [];
			loads.set(listId, heard);
			const isCurrent = () => loads.get(listId) === heard;
			update((s) => setList(s, listId, { ...list, status: "loading" }));
			try {
				const page = await retryOnNetworkError(
					() =>
						api.doneTasks(
							listId === ALL_DONE_TASKS ? null : listId,
							list?.next ?? null,
							DONE_TASKS_PAGE_SIZE,
						),
					retryDelaysMs,
				);
				if (!isCurrent()) return;
				loads.delete(listId);
				update((s) => replayEvents(withDoneTaskPage(s, listId, page), heard));
			} catch {
				if (!isCurrent()) return;
				loads.delete(listId);
				update((s) =>
					s.doneTasks?.lists[listId]
						? setList(s, listId, { ...list, status: "failed" })
						: s,
				);
			}
		},
	};
}

export type DoneTaskLists = ReturnType<typeof createDoneTaskLists>;
