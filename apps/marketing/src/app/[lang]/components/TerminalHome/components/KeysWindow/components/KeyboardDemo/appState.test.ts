import { describe, expect, test } from "bun:test";
import {
	type AppState,
	INITIAL_STATE,
	panesOf,
	pressBinding,
} from "./appState";

const keymap = "mac";

const press = (...bindings: (string | [string, number])[]): AppState =>
	bindings.reduce<AppState>((state, binding) => {
		const [bindingId, digit] = Array.isArray(binding) ? binding : [binding];
		return pressBinding(state, { bindingId, digit, keymap });
	}, INITIAL_STATE);

const openWorkspace = (state: AppState) => {
	const workspace = state.workspaces[state.activeWorkspace];
	if (!workspace) throw new Error("No open workspace");
	return workspace;
};

const openPanes = (state: AppState) => {
	const workspace = openWorkspace(state);
	const tab = workspace.tabs[workspace.activeTab];
	return tab ? panesOf(tab.layout).map(({ kind }) => kind) : [];
};

describe("pressBinding", () => {
	test("switches workspaces, wraps around and ignores an empty slot", () => {
		expect(press(["JUMP_TO_WORKSPACE_1", 3]).activeWorkspace).toBe(2);
		expect(press(["JUMP_TO_WORKSPACE_1", 9]).activeWorkspace).toBe(0);
		expect(press("PREV_WORKSPACE").activeWorkspace).toBe(2);
		expect(press("PREV_WORKSPACE", "NEXT_WORKSPACE").activeWorkspace).toBe(0);
	});

	test("opens a new workspace with no tabs", () => {
		const workspace = openWorkspace(press("QUICK_CREATE_WORKSPACE"));
		expect(workspace.name).toBe("calm-otter");
		expect(workspace.tabs).toEqual([]);
	});

	test("splits the focused pane until it is too small", () => {
		const state = press("SPLIT_RIGHT", "SPLIT_RIGHT", "SPLIT_RIGHT");
		expect(openPanes(state)).toEqual(["agent", "chat", "chat"]);
	});

	test("splits to the right with a terminal on Linux", () => {
		const state = pressBinding(INITIAL_STATE, {
			bindingId: "SPLIT_RIGHT",
			keymap: "linux",
		});
		expect(openPanes(state)).toEqual(["agent", "terminal"]);
	});

	test("splits downwards after a split to the right", () => {
		const { tabs } = openWorkspace(press("SPLIT_AUTO", "SPLIT_AUTO"));
		expect(tabs[0]?.layout).toMatchObject({
			direction: "right",
			first: { kind: "agent" },
			second: { direction: "down" },
		});
	});

	test("closes the tab with its last pane and opens it again", () => {
		const split = press("SPLIT_DOWN", "CLOSE_PANE");
		expect(openPanes(split)).toEqual(["agent"]);

		const closed = pressBinding(split, { bindingId: "CLOSE_PANE", keymap });
		expect(openWorkspace(closed).tabs).toEqual([]);

		const reopened = pressBinding(closed, { bindingId: "REOPEN_TAB", keymap });
		expect(openPanes(reopened)).toEqual(["agent"]);
	});

	test("opens the changes once", () => {
		const state = press("OPEN_DIFF_VIEWER", "NEW_CHAT", "OPEN_DIFF_VIEWER");
		expect(openWorkspace(state).tabs).toHaveLength(3);
		expect(openPanes(state)).toEqual(["changes"]);
	});

	test("names a shortcut it cannot draw until the next key", () => {
		expect(press("QUICK_OPEN").overlayBindingId).toBe("QUICK_OPEN");
		expect(press("QUICK_OPEN", "QUICK_OPEN").overlayBindingId).toBeUndefined();
		expect(press("QUICK_OPEN", "SPLIT_DOWN").overlayBindingId).toBeUndefined();
	});

	test("never opens more than nine tabs", () => {
		const chats = Array.from({ length: 9 }, () => "NEW_CHAT");
		const full = press(...chats, "CLOSE_TAB", "NEW_CHAT", "REOPEN_TAB");
		expect(openWorkspace(full).tabs).toHaveLength(9);
	});

	test("does nothing with tabs when none is open", () => {
		const empty = press("CLOSE_TAB", "NEXT_TAB", "SPLIT_RIGHT", "CLOSE_PANE");
		expect(openWorkspace(empty).tabs).toEqual([]);
	});
});
