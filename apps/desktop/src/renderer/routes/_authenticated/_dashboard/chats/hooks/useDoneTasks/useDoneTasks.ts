import { useCallback, useEffect } from "react";
import type { MoreDoneTasksStatus } from "../../components/MoreDoneTasks";
import { useChats } from "../useChats";

/**
 * Loads a list of done tasks while it is on screen: its first page at once, and
 * again after a reconnect, the next ones on `loadMore`. `listId` is a chat's id
 * or `ALL_DONE_TASKS`, or null while the list is not shown.
 */
export function useDoneTasks(listId: string | null): {
	status: MoreDoneTasksStatus;
	loadMore: () => void;
} {
	const chats = useChats();
	const lists = chats?.live.doneTasks;
	const doneTasks = chats?.state?.doneTasks;
	const list = listId ? doneTasks?.lists[listId] : undefined;
	const loadMore = useCallback(() => {
		if (listId) void lists?.loadMore(listId);
	}, [lists, listId]);
	useEffect(() => {
		if (listId && doneTasks && !doneTasks.lists[listId]) loadMore();
	}, [doneTasks, listId, loadMore]);

	const status = (): MoreDoneTasksStatus => {
		if (!listId || !doneTasks || list?.next === null) return "complete";
		if (!list || list.status === "loading") return "loading";
		return list.status === "failed" ? "failed" : "more";
	};
	return { status: status(), loadMore };
}
