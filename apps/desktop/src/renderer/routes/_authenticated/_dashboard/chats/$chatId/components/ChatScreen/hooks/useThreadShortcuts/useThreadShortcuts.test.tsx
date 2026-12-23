import { afterEach, expect, mock, test } from "bun:test";
import type { HotkeyId } from "renderer/hotkeys";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { getDispatchChord } = await import("renderer/hotkeys");
const { useThreadShortcuts } = await import("./useThreadShortcuts");

afterEach(() => {
	cleanup();
	document.body.replaceChildren();
});

const CODES: Record<string, string> = {
	left: "ArrowLeft",
	right: "ArrowRight",
};

function press(id: HotkeyId) {
	const parts = (getDispatchChord(id) ?? "").split("+");
	const last = parts.at(-1) ?? "";
	const code =
		CODES[last] ??
		(/^\d$/.test(last) ? `Digit${last}` : `Key${last.toUpperCase()}`);
	const init: KeyboardEventInit = {
		key: CODES[last] ?? last,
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

function setup(active: string | null, enabled = true) {
	const chat = document.createElement("div");
	const beside = document.createElement("div");
	for (const place of [chat, beside]) {
		place.append(document.createElement("input"));
		document.body.append(place);
	}
	const calls = { onShow: mock(), onClose: mock(), onNew: mock() };
	renderHook(() =>
		useThreadShortcuts({
			enabled,
			chatRef: { current: chat },
			tabs: ["a", "b"],
			active,
			...calls,
		}),
	);
	return {
		...calls,
		focus: (place: "chat" | "beside") =>
			(place === "chat" ? chat : beside).querySelector("input")?.focus(),
	};
}

test("the keys step through the tabs, the main conversation first, and wrap", () => {
	const { onShow } = setup(null);
	press("NEXT_TAB");
	press("PREV_TAB");
	press("JUMP_TO_TAB_3");
	press("JUMP_TO_TAB_9");
	expect(onShow.mock.calls).toEqual([["a"], ["b"], ["b"]]);
});

test("one press closes one thread, and the main conversation stays", () => {
	const thread = setup("a");
	press("CLOSE_PANE");
	expect(thread.onClose.mock.calls).toEqual([["a"]]);
	cleanup();
	const main = setup(null);
	press("CLOSE_PANE");
	expect(main.onClose).not.toHaveBeenCalled();
});

test("the keys act in the chat, not in a workspace open beside it", () => {
	const { onNew, focus } = setup(null);
	focus("beside");
	press("NEW_GROUP");
	expect(onNew).not.toHaveBeenCalled();
	focus("chat");
	press("NEW_GROUP");
	expect(onNew).toHaveBeenCalledTimes(1);
});

test("the keys do nothing while the server has no threads", () => {
	const { onNew } = setup(null, false);
	press("NEW_GROUP");
	expect(onNew).not.toHaveBeenCalled();
});
