import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, renderHook } from "@testing-library/react";
import { HOTKEYS, PLATFORM, useHotkeyOverridesStore } from "renderer/hotkeys";
import * as analytics from "renderer/lib/analytics";
import { browserRuntimeRegistry } from "../usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";
import { useTabShortcut } from "./useTabShortcut";

const originalOverrides = useHotkeyOverridesStore.getState().overrides;

afterEach(() => {
	cleanup();
	useHotkeyOverridesStore.setState({ overrides: originalOverrides });
});

function pressNewTerminal() {
	const init =
		PLATFORM === "mac"
			? { key: "`", code: "Backquote", ctrlKey: true }
			: { key: "t", code: "KeyT", ctrlKey: true, shiftKey: true };
	fireEvent.keyDown(document, init);
	fireEvent.keyUp(document, init);
}

test("New Terminal records the pane focused before the shortcut moves focus", () => {
	using _clock = spyOn(Date, "now").mockReturnValue(
		Date.parse("2026-12-30T00:00:00Z"),
	);
	using track = spyOn(analytics, "track").mockImplementation(() => {});
	const { getByRole } = render(
		<div data-pane-kind="chat-v3">
			<textarea />
		</div>,
	);
	const input = getByRole("textbox");
	input.focus();
	renderHook(() => useTabShortcut("NEW_GROUP", () => input.blur()));
	pressNewTerminal();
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

test("a shortcut forwarded from the browser records its pane without its ID", () => {
	using _clock = spyOn(Date, "now").mockReturnValue(
		Date.parse("2027-01-01T00:00:00Z"),
	);
	using track = spyOn(analytics, "track").mockImplementation(() => {});
	using _focus = spyOn(
		browserRuntimeRegistry,
		"getFocusedPaneId",
	).mockReturnValue("private-pane");
	renderHook(() => useTabShortcut("NEW_GROUP", () => {}));
	pressNewTerminal();
	expect(track.mock.calls).toEqual([
		[
			"workspace_tab_shortcut_used",
			{ action: "new_terminal", focused_pane: "browser", is_default: true },
		],
	]);
});

test("a reassigned default still counts as the default binding", () => {
	using _clock = spyOn(Date, "now").mockReturnValue(
		Date.parse("2027-01-01T00:00:00Z"),
	);
	using track = spyOn(analytics, "track").mockImplementation(() => {});
	useHotkeyOverridesStore
		.getState()
		.setOverride("NEW_GROUP", HOTKEYS.NEW_GROUP.key);
	renderHook(() => useTabShortcut("NEW_GROUP", () => {}));
	pressNewTerminal();
	expect(track.mock.calls[0]?.[1]?.is_default).toBe(true);
});

test("only the remapped shortcut fires and its keys stay private", () => {
	using _clock = spyOn(Date, "now").mockReturnValue(
		Date.parse("2027-01-12T23:59:59Z"),
	);
	using track = spyOn(analytics, "track").mockImplementation(() => {});
	useHotkeyOverridesStore
		.getState()
		.setOverride(
			"NEW_CHAT",
			PLATFORM === "mac" ? "ctrl+backquote" : "ctrl+shift+t",
		);
	const open = mock(() => {});
	renderHook(() => useTabShortcut("NEW_CHAT", open));
	fireEvent.keyDown(document, { key: "a", code: "KeyA" });
	fireEvent.keyUp(document, { key: "a", code: "KeyA" });
	pressNewTerminal();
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

test("shortcuts keep working without tracking before and after the study", () => {
	using clock = spyOn(Date, "now");
	using track = spyOn(analytics, "track").mockImplementation(() => {});
	const open = mock(() => {});
	renderHook(() => useTabShortcut("NEW_GROUP", open));
	clock.mockReturnValue(Date.parse("2026-12-29T23:59:59Z"));
	pressNewTerminal();
	clock.mockReturnValue(Date.parse("2027-01-13T00:00:00Z"));
	pressNewTerminal();
	expect(open).toHaveBeenCalledTimes(2);
	expect(track).not.toHaveBeenCalled();
});

test("New Chat from a terminal only opens chat", () => {
	using _track = spyOn(analytics, "track").mockImplementation(() => {});
	const { getByRole } = render(
		<div data-pane-kind="terminal">
			<textarea />
		</div>,
	);
	getByRole("textbox").focus();
	const chat = mock(() => {});
	const terminal = mock(() => {});
	renderHook(() => {
		useTabShortcut("NEW_CHAT", chat);
		useTabShortcut("NEW_GROUP", terminal);
	});
	const init =
		PLATFORM === "mac"
			? { key: "t", code: "KeyT", metaKey: true }
			: { key: "j", code: "KeyJ", ctrlKey: true, shiftKey: true, altKey: true };
	for (const type of ["keydown", "keyup"]) {
		const event = new KeyboardEvent(type, { ...init, bubbles: true });
		event.getModifierState = () => false;
		fireEvent(document, event);
	}
	expect(chat).toHaveBeenCalledTimes(1);
	expect(terminal).not.toHaveBeenCalled();
});
