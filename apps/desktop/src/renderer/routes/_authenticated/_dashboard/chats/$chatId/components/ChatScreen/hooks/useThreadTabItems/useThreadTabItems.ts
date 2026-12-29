import { useLingui } from "@lingui/react/macro";
import {
	type Chat,
	type ChatState,
	chatDevs,
	findThread,
	type Thread,
	type ThreadStatus,
	threadOfTask,
	threadStatus,
	threadTitle,
} from "@superset/chats-core";
import { isNewThread } from "@superset/chats-sync";
import { useEffect, useRef } from "react";
import type { IconType } from "react-icons";
import { LuMessageSquare, LuSquareCheck } from "react-icons/lu";
import { taskIdOfTab } from "../../../../../stores/threadTabsStore";
import { isThreadGone } from "../../../../utils/isThreadGone";
import { threadIcon } from "../../../../utils/threadIcon";
import { withoutAddressee } from "../../utils/withoutAddressee";

export interface ThreadTabItem {
	id: string;
	title: string;
	icon: IconType;
	status: ThreadStatus;
	/** There are messages the person did not see. */
	isUnread: boolean;
}

interface UseThreadTabItemsOptions {
	state: ChatState | null;
	chat: Chat | undefined;
	tabs: string[];
	active: string | null;
	/** Loads a thread without its messages. */
	look: ((threadId: string) => Promise<void>) | undefined;
	onGone: (tab: string) => void;
}

function whatGoesOn(
	state: ChatState,
	thread: Thread | undefined,
	isActive: boolean,
): Pick<ThreadTabItem, "status" | "isUnread"> {
	return {
		status: thread ? threadStatus(state, thread) : "done",
		isUnread: !isActive && !!thread && thread.unread > 0,
	};
}

/** The open tabs as they show. A thread from before the ones loaded is asked for, and one that is gone closes its tab. */
export function useThreadTabItems({
	state,
	chat,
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
				if (isThreadGone(error)) gone.current(id);
			});
	}, [missing, look]);

	if (!state) return [];
	const devs = chat ? chatDevs(state, chat) : [];
	return tabs.map((id) => {
		const taskId = taskIdOfTab(id);
		if (taskId) {
			const task = state.tasks.find((candidate) => candidate.id === taskId);
			return {
				id,
				title: task?.title ?? t({ message: "Task" }),
				icon: LuSquareCheck,
				...whatGoesOn(state, threadOfTask(state, taskId), id === active),
			};
		}
		if (isNewThread(id))
			return {
				id,
				title: t({ message: "New thread" }),
				icon: LuMessageSquare,
				...whatGoesOn(state, undefined, false),
			};
		const thread = findThread(state, id);
		return {
			id,
			title:
				withoutAddressee((thread && threadTitle(state, thread)) || "", devs) ||
				t({ message: "Thread" }),
			icon: threadIcon(state, thread ?? null),
			...whatGoesOn(state, thread, id === active),
		};
	});
}
