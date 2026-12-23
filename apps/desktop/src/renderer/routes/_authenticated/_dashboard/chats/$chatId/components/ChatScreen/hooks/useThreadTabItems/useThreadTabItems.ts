import { useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	findThread,
	type Thread,
	threadOfTask,
	threadStatus,
	threadTitle,
} from "@superset/chats-core";
import { ApiError, isNewThread } from "@superset/chats-sync";
import { useEffect, useRef } from "react";
import type { IconType } from "react-icons";
import { LuMessageSquare, LuSquareCheck } from "react-icons/lu";
import { taskIdOfTab } from "../../../../../stores/threadTabsStore";
import { threadIcon } from "../../../../utils/threadIcon";

const NOT_FOUND = 404;

/** `needsYou`: an open question. `unread`: messages the person did not see. */
export type ThreadMark = "needsYou" | "unread";

export interface ThreadTabItem {
	id: string;
	title: string;
	icon: IconType;
	mark: ThreadMark | null;
}

interface UseThreadTabItemsOptions {
	state: ChatState | null;
	tabs: string[];
	active: string | null;
	/** Loads a thread without its messages. */
	look: ((threadId: string) => Promise<void>) | undefined;
	onGone: (tab: string) => void;
}

function markOf(state: ChatState, thread: Thread | undefined) {
	if (!thread) return null;
	if (threadStatus(state, thread) === "needsYou") return "needsYou";
	return thread.unread > 0 ? "unread" : null;
}

/** The open tabs as they show. A thread from before the ones loaded is asked for, and one that is gone closes its tab. */
export function useThreadTabItems({
	state,
	tabs,
	active,
	look,
	onGone,
}: UseThreadTabItemsOptions): ThreadTabItem[] {
	const { t } = useLingui();
	const gone = useRef(onGone);
	gone.current = onGone;
	const missing = state?.threads
		? tabs
				.filter(
					(tab) =>
						!taskIdOfTab(tab) && !isNewThread(tab) && !findThread(state, tab),
				)
				.join()
		: "";
	useEffect(() => {
		if (!missing || !look) return;
		for (const id of missing.split(","))
			look(id).catch((error: unknown) => {
				if (error instanceof ApiError && error.status === NOT_FOUND)
					gone.current(id);
			});
	}, [missing, look]);

	if (!state) return [];
	return tabs.map((id) => {
		const taskId = taskIdOfTab(id);
		if (taskId) {
			const task = state.tasks.find((candidate) => candidate.id === taskId);
			return {
				id,
				title: task?.title ?? t({ message: "Task" }),
				icon: LuSquareCheck,
				mark: id === active ? null : markOf(state, threadOfTask(state, taskId)),
			};
		}
		if (isNewThread(id))
			return {
				id,
				title: t({ message: "New thread" }),
				icon: LuMessageSquare,
				mark: null,
			};
		const thread = findThread(state, id);
		return {
			id,
			title: (thread && threadTitle(state, thread)) || t({ message: "Thread" }),
			icon: threadIcon(state, thread ?? null),
			mark: id === active ? null : markOf(state, thread),
		};
	});
}
