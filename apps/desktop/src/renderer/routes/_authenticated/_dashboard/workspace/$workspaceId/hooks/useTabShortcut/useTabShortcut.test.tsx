import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, renderHook } from "@testing-library/react";
import { PLATFORM, useHotkeyOverridesStore } from "renderer/hotkeys";
import * as analytics from "renderer/lib/analytics";
import { useTabShortcut } from "./useTabShortcut";

const originalOverrides = useHotkeyOverridesStore.getState().overrides;

afterEach(() => {
	cleanup();
	useHotkeyOverridesStore.setState({ overrides: originalOverrides });
});

function pressT() {
	const mac = PLATFORM === "mac";
	const init = {
		key: "t",
		code: "KeyT",
		metaKey: mac,
		ctrlKey: !mac,
		shiftKey: !mac,
	};
	fireEvent.keyDown(document, init);
	fireEvent.keyUp(document, init);
}

test("New Terminal records the pane focused before the shortcut moves focus", () => {
	using track = spyOn(analytics, "track").mockImplementation(() => {});
	const { getByRole } = render(
		<div data-pane-kind="chat-v3">
			<textarea />
		</div>,
	);
	const input = getByRole("textbox");
	input.focus();
	renderHook(() => useTabShortcut("NEW_GROUP", () => input.blur()));
	pressT();
	expect(document.activeElement).not.toBe(input);
	expect(track.mock.calls).toEqual([
		[
			"workspace_tab_shortcut_used",
			{
				action: "new_terminal",
				focused_pane: "chat",
				is_default: true,
			},
		],
	]);
});

test("only the remapped shortcut fires and its keys stay private", () => {
	using track = spyOn(analytics, "track").mockImplementation(() => {});
	useHotkeyOverridesStore
		.getState()
		.setOverride("NEW_CHAT", PLATFORM === "mac" ? "meta+t" : "ctrl+shift+t");
	const open = mock(() => {});
	renderHook(() => useTabShortcut("NEW_CHAT", open));
	fireEvent.keyDown(document, { key: "a", code: "KeyA" });
	fireEvent.keyUp(document, { key: "a", code: "KeyA" });
	pressT();
	expect(open).toHaveBeenCalledTimes(1);
	expect(track.mock.calls).toEqual([
		[
			"workspace_tab_shortcut_used",
			{
				action: "new_chat",
				focused_pane: "none",
				is_default: false,
			},
		],
	]);
});
