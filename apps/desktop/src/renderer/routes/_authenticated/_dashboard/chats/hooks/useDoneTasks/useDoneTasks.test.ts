import { afterEach, describe, expect, mock, test } from "bun:test";
import { ALL_DONE_TASKS, type DoneTasks } from "@superset/chats-core";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useChatsBridge } from "../../stores/chatsBridge";
import type { ChatsStore } from "../useChatsStore";
import { useDoneTasks } from "./useDoneTasks";

const loadMore = mock(async (_listId: string) => {});
const live = { doneTasks: { loadMore } };

const show = (doneTasks: DoneTasks | undefined) =>
	useChatsBridge
		.getState()
		.setStore({ state: { doneTasks }, live } as unknown as ChatsStore);
const lists = (lists: DoneTasks["lists"]): DoneTasks => ({
	lists,
	unconfirmed: [],
});

afterEach(() => {
	cleanup();
	useChatsBridge.getState().setStore(null);
	loadMore.mockClear();
});

describe("useDoneTasks", () => {
	test("asks for the list once it is shown, and again after each reconnect", () => {
		show(lists({}));
		const { result, rerender } = renderHook(
			({ listId }: { listId: string | null }) => useDoneTasks(listId),
			{ initialProps: { listId: null as string | null } },
		);
		expect(result.current.status).toBe("complete");
		expect(loadMore).not.toHaveBeenCalled();

		rerender({ listId: ALL_DONE_TASKS });
		expect(result.current.status).toBe("loading");
		expect(loadMore.mock.calls).toEqual([[ALL_DONE_TASKS]]);

		act(() => show(lists({})));
		expect(loadMore).toHaveBeenCalledTimes(2);
	});

	test("says whether there are more, and does not ask again after a failure by itself", () => {
		show(lists({ c1: { status: "idle", next: { at: "", id: "t1" } } }));
		const { result } = renderHook(() => useDoneTasks("c1"));
		expect(result.current.status).toBe("more");
		act(() => show(lists({ c1: { status: "failed" } })));
		expect(result.current.status).toBe("failed");
		expect(loadMore).not.toHaveBeenCalled();
		act(() => result.current.loadMore());
		expect(loadMore.mock.calls).toEqual([["c1"]]);
		act(() => show(lists({ c1: { status: "idle", next: null } })));
		expect(result.current.status).toBe("complete");
	});

	test("asks nothing of a server that sent the done tasks at the start", () => {
		show(undefined);
		const { result } = renderHook(() => useDoneTasks("c1"));
		expect(result.current.status).toBe("complete");
		expect(loadMore).not.toHaveBeenCalled();
	});
});
