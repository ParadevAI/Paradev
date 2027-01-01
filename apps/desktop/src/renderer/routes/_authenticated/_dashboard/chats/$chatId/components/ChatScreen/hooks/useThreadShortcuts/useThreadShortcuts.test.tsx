import { afterEach, expect, mock, test } from "bun:test";
import type { HotkeyId } from "renderer/hotkeys";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { getDispatchChord, PLATFORM, useHotkeyOverridesStore } = await import(
	"renderer/hotkeys"
);
const { useThreadShortcuts } = await import("./useThreadShortcuts");

afterEach(() => {
	cleanup();
	document.body.replaceChildren();
});

const CODES: Record<string, string> = {
	left: "ArrowLeft",
	right: "ArrowRight",
	tab: "Tab",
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
	const list = document.createElement("div");
	chat.dataset.paneArea = "center";
	for (const place of [chat, list]) {
		place.append(document.createElement("input"));
		document.body.append(place);
	}
	const calls = {
		onShow: mock(),
		onClose: mock(),
		onCloseTab: mock(),
		onNew: mock(),
	};
	renderHook(() =>
		useThreadShortcuts({
			enabled,
			tabs: ["a", "b"],
			active,
			...calls,
			onClose: active === null ? undefined : calls.onClose,
			onCloseTab: active === null ? undefined : calls.onCloseTab,
		}),
	);
	return {
		...calls,
		focus: (place: "chat" | "list") =>
			(place === "chat" ? chat : list).querySelector("input")?.focus(),
	};
}

test("the keys step through the tabs, the main conversation first, and wrap", () => {
	const { onShow } = setup(null);
	press("NEXT_TAB");
	press("PREV_TAB");
	press("JUMP_TO_TAB_3");
	press("JUMP_TO_TAB_9");
	press("NEXT_TAB_ALT");
	press("PREV_TAB_ALT");
	expect(onShow.mock.calls).toEqual([["a"], ["b"], ["b"], ["a"], ["b"]]);
});

test("one press closes one tab, and the main conversation stays", () => {
	const thread = setup("a");
	press("CLOSE_PANE");
	expect(thread.onClose).toHaveBeenCalledTimes(1);
	expect(thread.onCloseTab).not.toHaveBeenCalled();
	press("CLOSE_TAB");
	expect(thread.onClose).toHaveBeenCalledTimes(1);
	expect(thread.onCloseTab).toHaveBeenCalledTimes(1);
	cleanup();
	const main = setup(null);
	press("CLOSE_PANE");
	press("CLOSE_TAB");
	expect(main.onClose).not.toHaveBeenCalled();
	expect(main.onCloseTab).not.toHaveBeenCalled();
});

test("the keys act in the chat, not in the list of chats", () => {
	const { onNew, focus } = setup(null);
	focus("list");
	press(PLATFORM === "mac" ? "NEW_CHAT" : "NEW_GROUP");
	expect(onNew).not.toHaveBeenCalled();
	focus("chat");
	press(PLATFORM === "mac" ? "NEW_CHAT" : "NEW_GROUP");
	expect(onNew).toHaveBeenCalledTimes(1);
});

test("the keys do nothing while the server has no threads", () => {
	const { onNew } = setup(null, false);
	press(PLATFORM === "mac" ? "NEW_CHAT" : "NEW_GROUP");
	expect(onNew).not.toHaveBeenCalled();
});

test("unassigning New Chat keeps the New Terminal key available for threads", () => {
	const { overrides, setOverride } = useHotkeyOverridesStore.getState();
	try {
		setOverride("NEW_CHAT", null);
		const { onNew } = setup(null);
		press("NEW_GROUP");
		expect(onNew).toHaveBeenCalledTimes(1);
	} finally {
		useHotkeyOverridesStore.setState({ overrides });
	}
});

test("a custom new tab binding still opens a thread", () => {
	const { overrides, setOverride } = useHotkeyOverridesStore.getState();
	try {
		setOverride("NEW_GROUP", "meta+shift+j");
		const { onNew } = setup(null);
		press("NEW_GROUP");
		expect(onNew).toHaveBeenCalledTimes(1);
	} finally {
		useHotkeyOverridesStore.setState({ overrides });
	}
});
