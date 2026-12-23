import { afterEach, expect, mock, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { getDispatchChord } = await import("renderer/hotkeys");
const { useChatListShortcuts } = await import("./useChatListShortcuts");

afterEach(cleanup);

function press(id: "PREV_WORKSPACE" | "NEXT_WORKSPACE") {
	const parts = (getDispatchChord(id) ?? "").split("+");
	const code = id === "PREV_WORKSPACE" ? "ArrowUp" : "ArrowDown";
	const init: KeyboardEventInit = {
		key: code,
		code,
		metaKey: parts.includes("meta"),
		ctrlKey: parts.includes("ctrl"),
		shiftKey: parts.includes("shift"),
		altKey: parts.includes("alt"),
		bubbles: true,
		cancelable: true,
	};
	act(() => {
		for (const type of ["keydown", "keyup"]) {
			const event = new KeyboardEvent(type, init);
			// happy-dom reports AltGraph for a plain Alt, which hotkeys ignore.
			event.getModifierState = () => false;
			document.dispatchEvent(event);
		}
	});
}

test("the keys step through the chats in the sidebar's order and wrap at both ends", () => {
	const onOpen = mock((_chatId: string) => {});
	const chatIds = ["a", "b", "c"];
	const view = renderHook(
		({ activeChatId }: { activeChatId: string | null }) =>
			useChatListShortcuts({ chatIds, activeChatId, onOpen }),
		{ initialProps: { activeChatId: "a" as string | null } },
	);
	press("NEXT_WORKSPACE");
	press("PREV_WORKSPACE");
	view.rerender({ activeChatId: "c" });
	press("NEXT_WORKSPACE");
	view.rerender({ activeChatId: "gone" });
	press("NEXT_WORKSPACE");
	press("PREV_WORKSPACE");
	view.rerender({ activeChatId: null });
	press("NEXT_WORKSPACE");
	expect(onOpen.mock.calls.map(([chatId]) => chatId)).toEqual([
		"b",
		"c",
		"a",
		"a",
		"c",
	]);
});
