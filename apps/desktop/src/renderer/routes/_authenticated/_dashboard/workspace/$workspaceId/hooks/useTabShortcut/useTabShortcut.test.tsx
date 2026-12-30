import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, renderHook } from "@testing-library/react";
import { HOTKEYS, PLATFORM, useHotkeyOverridesStore } from "renderer/hotkeys";
import { migrateHotkeyOverrides } from "renderer/hotkeys/stores/hotkeyOverridesStore";
import * as analytics from "renderer/lib/analytics";
import { browserRuntimeRegistry } from "../usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";
import { shortcutPaneKind, useTabShortcut } from "./useTabShortcut";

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
		shiftKey: true,
	};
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
	pressT();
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
	pressT();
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
			PLATFORM === "mac" ? "meta+shift+t" : "ctrl+shift+t",
		);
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

test("a saved Mac chat shortcut opens only chat after upgrading", () => {
	using _track = spyOn(analytics, "track").mockImplementation(() => {});
	const state = migrateHotkeyOverrides(
		{
			overrides: {
				NEW_CHAT: { version: 2, mode: "logical", chord: "meta+shift+t" },
			},
		},
		1,
		"mac",
	);
	expect(state.overrides.NEW_GROUP).toMatchObject({ chord: "meta+t" });
	useHotkeyOverridesStore.setState(state);
	const open = mock(() => {});
	renderHook(() => {
		useTabShortcut("NEW_CHAT", open);
		useTabShortcut("NEW_GROUP", open);
	});
	const init = { key: "t", code: "KeyT", metaKey: true, shiftKey: true };
	fireEvent.keyDown(document, init);
	fireEvent.keyUp(document, init);
	expect(open).toHaveBeenCalledTimes(1);
	expect(open).toHaveBeenCalledWith("chat");
});

test("shortcuts keep working without tracking before and after the study", () => {
	using clock = spyOn(Date, "now");
	using track = spyOn(analytics, "track").mockImplementation(() => {});
	const open = mock(() => {});
	renderHook(() => useTabShortcut("NEW_GROUP", open));
	clock.mockReturnValue(Date.parse("2026-12-29T23:59:59Z"));
	pressT();
	clock.mockReturnValue(Date.parse("2027-01-13T00:00:00Z"));
	pressT();
	expect(open).toHaveBeenCalledTimes(2);
	expect(track).not.toHaveBeenCalled();
});

test("default Mac New Chat and Split Right follow terminal focus", () => {
	for (const id of ["NEW_CHAT", "SPLIT_RIGHT"] as const) {
		expect(shortcutPaneKind(id, "mac", "terminal")).toBe("terminal");
		expect(shortcutPaneKind(id, "mac", "chat")).toBe("chat");
		expect(shortcutPaneKind(id, "mac", "file")).toBe("chat");
	}
	expect(shortcutPaneKind("NEW_CHAT", "mac", "none")).toBe("chat");
	expect(shortcutPaneKind("NEW_GROUP", "mac", "chat")).toBe("terminal");
});

test("an explicit Mac chat binding keeps opening chat when it becomes the default", () => {
	useHotkeyOverridesStore.getState().setOverride("NEW_CHAT", {
		version: 2,
		mode: "logical",
		chord: "meta+t",
	});
	expect(shortcutPaneKind("NEW_CHAT", "mac", "terminal")).toBe("chat");
});

test("a remapped Split Right keeps opening a terminal", () => {
	useHotkeyOverridesStore.getState().setOverride("SPLIT_RIGHT", "meta+shift+x");
	expect(shortcutPaneKind("SPLIT_RIGHT", "mac", "chat")).toBe("terminal");
});

test("non-Mac bindings keep their original actions", () => {
	for (const platform of ["windows", "linux"] as const) {
		expect(shortcutPaneKind("NEW_CHAT", platform, "terminal")).toBe("chat");
		expect(shortcutPaneKind("SPLIT_RIGHT", platform, "chat")).toBe("terminal");
	}
});

test("Split Right does not count as opening a tab", () => {
	using _clock = spyOn(Date, "now").mockReturnValue(
		Date.parse("2027-01-01T00:00:00Z"),
	);
	using track = spyOn(analytics, "track").mockImplementation(() => {});
	const open = mock(() => {});
	renderHook(() => useTabShortcut("SPLIT_RIGHT", open));
	const mac = PLATFORM === "mac";
	const init = {
		key: "d",
		code: "KeyD",
		metaKey: mac,
		ctrlKey: !mac,
		shiftKey: !mac,
	};
	fireEvent.keyDown(document, init);
	fireEvent.keyUp(document, init);
	expect(open).toHaveBeenCalledWith(mac ? "chat" : "terminal");
	expect(track).not.toHaveBeenCalled();
});
