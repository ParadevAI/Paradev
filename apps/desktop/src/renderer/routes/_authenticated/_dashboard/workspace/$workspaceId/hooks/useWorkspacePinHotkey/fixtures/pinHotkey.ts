import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register();
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const rows = new Map<string, { sidebarState: { pinnedAt: number | null } }>();
const setWorkspacePinned = mock(
	(_workspaceId: string, _projectId: string | null, _pinned: boolean) => {},
);
mock.module(
	"renderer/routes/_authenticated/providers/CollectionsProvider",
	() => ({ useCollections: () => ({ workspaceLocalState: rows }) }),
);
mock.module(
	"renderer/routes/_authenticated/hooks/useDashboardSidebarState",
	() => ({ useDashboardSidebarState: () => ({ setWorkspacePinned }) }),
);

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useHotkeyOverridesStore } = await import(
	"renderer/hotkeys/stores/hotkeyOverridesStore"
);
const { useWorkspacePinHotkey } = await import("../useWorkspacePinHotkey");

function pressPinHotkey() {
	const init = {
		key: "x",
		code: "KeyX",
		ctrlKey: true,
		shiftKey: true,
		bubbles: true,
	};
	act(() => {
		document.dispatchEvent(new KeyboardEvent("keydown", init));
		document.dispatchEvent(new KeyboardEvent("keyup", init));
	});
}

beforeEach(() => {
	rows.clear();
	setWorkspacePinned.mockClear();
	useHotkeyOverridesStore.setState({
		overrides: { TOGGLE_PIN_WORKSPACE: "ctrl+shift+x" },
	});
});
afterEach(cleanup);

test("pins the open workspace, then unpins it on the next press", () => {
	rows.set("workspace", { sidebarState: { pinnedAt: null } });
	renderHook(() => useWorkspacePinHotkey("workspace", "project"));

	pressPinHotkey();
	expect(setWorkspacePinned.mock.calls).toEqual([
		["workspace", "project", true],
	]);

	rows.set("workspace", { sidebarState: { pinnedAt: 1 } });
	pressPinHotkey();
	expect(setWorkspacePinned).toHaveBeenLastCalledWith(
		"workspace",
		"project",
		false,
	);
});

test("pins a workspace that has no sidebar row yet", () => {
	renderHook(() => useWorkspacePinHotkey("session", null));
	pressPinHotkey();
	expect(setWorkspacePinned.mock.calls).toEqual([["session", null, true]]);
});

test("does nothing until the user assigns a key", () => {
	useHotkeyOverridesStore.setState({ overrides: {} });
	renderHook(() => useWorkspacePinHotkey("workspace", "project"));
	pressPinHotkey();
	expect(setWorkspacePinned).not.toHaveBeenCalled();
});
