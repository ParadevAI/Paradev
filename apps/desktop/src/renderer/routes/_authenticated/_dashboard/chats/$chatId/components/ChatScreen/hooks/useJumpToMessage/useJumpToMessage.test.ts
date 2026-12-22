import { afterEach, expect, mock, test } from "bun:test";
import type { ChatState } from "@superset/chats-core";
import { fromBootstrap } from "@superset/chats-sync";
import { apiMessage, bootstrap } from "@superset/chats-sync/test-fixtures";

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useJumpToMessage } = await import("./useJumpToMessage");

afterEach(cleanup);

const holding = (...ids: string[]): ChatState =>
	fromBootstrap(
		bootstrap({
			messages: ids.map((id) => apiMessage({ id })),
			groupsWithOlderMessages: ["g-me"],
		}),
	);

function setup(loadOlder: () => Promise<void>) {
	const show = mock((_messageId: string) => {});
	const hook = renderHook(
		({ state }: { state: ChatState }) =>
			useJumpToMessage({ state, chatId: "g-me", loadOlder, show }),
		{ initialProps: { state: holding("m9") } },
	);
	return { hook, show };
}

test("shows a loaded message at once, and an older one when its page is in", async () => {
	const loadOlder = mock(() => new Promise<void>(() => {}));
	const { hook, show } = setup(loadOlder);
	act(() => hook.result.current("m9"));
	expect(show.mock.calls).toEqual([["m9"]]);
	expect(loadOlder).not.toHaveBeenCalled();

	act(() => hook.result.current("m1"));
	expect(loadOlder).toHaveBeenCalledTimes(1);
	expect(show).toHaveBeenCalledTimes(1);
	hook.rerender({ state: holding("m1", "m9") });
	expect(show.mock.calls.at(-1)).toEqual(["m1"]);
});

test("gives up after a few pages without the message", async () => {
	const loadOlder = mock(async () => {});
	const { hook, show } = setup(loadOlder);
	await act(async () => hook.result.current("gone"));
	await act(async () => {});
	expect(loadOlder).toHaveBeenCalledTimes(4);
	expect(show).not.toHaveBeenCalled();
});
