import {
	CLAUDE_SESSION,
	CODEX_SESSION,
	OPENCODE_SESSION,
	type Session,
} from "../../../../sessions";
import type { Keymap } from "./bindings";

export type PaneKind = "agent" | "terminal" | "chat" | "browser" | "changes";

export interface DemoPane {
	id: number;
	kind: PaneKind;
}

export interface Split {
	id: number;
	direction: "right" | "down";
	first: Layout;
	second: Layout;
}

export type Layout = DemoPane | Split;

export interface DemoTab {
	id: number;
	layout: Layout;
	focusedPaneId: number;
}

export interface DemoWorkspace {
	name: string;
	branch: string;
	session?: Session;
	tabs: DemoTab[];
	activeTab: number;
	closed: DemoTab[];
}

export interface AppState {
	workspaces: DemoWorkspace[];
	activeWorkspace: number;
	showWorkspaces: boolean;
	showChanges: boolean;
	overlayBindingId?: string;
	nextId: number;
}

export interface KeyPress {
	bindingId: string;
	digit?: number;
	keymap: Keymap;
}

const SESSIONS = [CLAUDE_SESSION, CODEX_SESSION, OPENCODE_SESSION];
const QUICK_CREATE_NAMES = [
	"calm-otter",
	"swift-maple",
	"quiet-fern",
	"brave-kiwi",
];
const MAX_TABS = 9;
const MAX_DRAWABLE_SPLITS: Record<Split["direction"], number> = {
	right: 2,
	down: 1,
};

export const INITIAL_STATE: AppState = {
	workspaces: SESSIONS.map((session, index) => ({
		name: `race-${session.agent}`,
		branch: `race/${session.agent}`,
		session,
		tabs: [
			{ id: index, layout: { id: index, kind: "agent" }, focusedPaneId: index },
		],
		activeTab: 0,
		closed: [],
	})),
	activeWorkspace: 0,
	showWorkspaces: true,
	showChanges: true,
	nextId: SESSIONS.length,
};

export function isSplit(layout: Layout): layout is Split {
	return "direction" in layout;
}

export function panesOf(layout: Layout): DemoPane[] {
	return isSplit(layout)
		? [...panesOf(layout.first), ...panesOf(layout.second)]
		: [layout];
}

function splitPane(
	layout: Layout,
	target: number,
	split: Omit<Split, "first">,
	depth = 0,
): Layout {
	if (!isSplit(layout)) {
		return layout.id === target && depth < MAX_DRAWABLE_SPLITS[split.direction]
			? { ...split, first: layout }
			: layout;
	}
	const nextDepth = layout.direction === split.direction ? depth + 1 : depth;
	return {
		...layout,
		first: splitPane(layout.first, target, split, nextDepth),
		second: splitPane(layout.second, target, split, nextDepth),
	};
}

function removePane(layout: Layout, target: number): Layout | null {
	if (!isSplit(layout)) return layout.id === target ? null : layout;
	const first = removePane(layout.first, target);
	const second = removePane(layout.second, target);
	return first && second ? { ...layout, first, second } : (first ?? second);
}

function parentDirection(
	layout: Layout,
	target: number,
): Split["direction"] | null {
	if (!isSplit(layout)) return null;
	if (layout.first.id === target || layout.second.id === target) {
		return layout.direction;
	}
	return (
		parentDirection(layout.first, target) ??
		parentDirection(layout.second, target)
	);
}

const replaceAt = <T>(items: T[], index: number, item: T): T[] =>
	items.map((current, position) => (position === index ? item : current));

function indexAfterRemoval(index: number, countAfter: number): number {
	return Math.max(0, Math.min(index, countAfter - 1));
}

const wrap = (index: number, count: number) => (index + count) % count;

export function pressBinding(
	state: AppState,
	{ bindingId, digit = 1, keymap }: KeyPress,
): AppState {
	const workspace = state.workspaces[state.activeWorkspace];
	if (!workspace) return state;
	const { tabs } = workspace;
	const tab = tabs[workspace.activeTab];
	const unchanged: AppState = { ...state, overlayBindingId: undefined };

	const openWorkspace = (activeWorkspace: number): AppState =>
		state.workspaces[activeWorkspace]
			? { ...unchanged, activeWorkspace }
			: unchanged;

	const update = (changes: Partial<DemoWorkspace>): AppState => ({
		...unchanged,
		workspaces: replaceAt(state.workspaces, state.activeWorkspace, {
			...workspace,
			...changes,
		}),
	});

	const openTab = (activeTab: number): AppState =>
		tabs[activeTab] ? update({ activeTab }) : unchanged;

	const addTab = (kind: PaneKind): AppState => {
		if (tabs.length === MAX_TABS) return unchanged;
		const id = state.nextId;
		return {
			...update({
				tabs: [...tabs, { id, layout: { id, kind }, focusedPaneId: id }],
				activeTab: tabs.length,
			}),
			nextId: id + 1,
		};
	};

	const split = (
		direction: Split["direction"],
		kind: PaneKind = "terminal",
	): AppState => {
		if (!tab) return unchanged;
		const pane = state.nextId;
		const layout = splitPane(tab.layout, tab.focusedPaneId, {
			id: pane + 1,
			direction,
			second: { id: pane, kind },
		});
		if (panesOf(layout).length === panesOf(tab.layout).length) {
			return unchanged;
		}
		return {
			...update({
				tabs: replaceAt(tabs, workspace.activeTab, {
					...tab,
					layout,
					focusedPaneId: pane,
				}),
			}),
			nextId: pane + 2,
		};
	};

	const closeTab = (): AppState =>
		tab
			? update({
					tabs: tabs.filter((candidate) => candidate !== tab),
					activeTab: indexAfterRemoval(workspace.activeTab, tabs.length - 1),
					closed: [...workspace.closed, tab],
				})
			: unchanged;

	const closePane = (): AppState => {
		const layout = tab && removePane(tab.layout, tab.focusedPaneId);
		if (!layout) return closeTab();
		const panes = panesOf(layout);
		const position = panesOf(tab.layout).findIndex(
			({ id }) => id === tab.focusedPaneId,
		);
		const focusedPaneId =
			panes[indexAfterRemoval(position, panes.length)]?.id ?? tab.focusedPaneId;
		return update({
			tabs: replaceAt(tabs, workspace.activeTab, {
				...tab,
				layout,
				focusedPaneId,
			}),
		});
	};

	switch (bindingId) {
		case "JUMP_TO_WORKSPACE_1":
			return openWorkspace(digit - 1);
		case "PREV_WORKSPACE":
			return openWorkspace(
				wrap(state.activeWorkspace - 1, state.workspaces.length),
			);
		case "NEXT_WORKSPACE":
			return openWorkspace(
				wrap(state.activeWorkspace + 1, state.workspaces.length),
			);
		case "QUICK_CREATE_WORKSPACE": {
			const name =
				QUICK_CREATE_NAMES[state.workspaces.length - SESSIONS.length];
			if (!name) return unchanged;
			return {
				...unchanged,
				workspaces: [
					...state.workspaces,
					{ name, branch: name, tabs: [], activeTab: 0, closed: [] },
				],
				activeWorkspace: state.workspaces.length,
			};
		}
		case "TOGGLE_WORKSPACE_SIDEBAR":
			return { ...unchanged, showWorkspaces: !state.showWorkspaces };
		case "TOGGLE_SIDEBAR":
			return { ...unchanged, showChanges: !state.showChanges };
		case "NEW_GROUP":
			return addTab("terminal");
		case "NEW_CHAT":
			return addTab("chat");
		case "NEW_BROWSER":
			return addTab("browser");
		case "OPEN_DIFF_VIEWER": {
			const open = tabs.findIndex(({ layout }) =>
				panesOf(layout).some(({ kind }) => kind === "changes"),
			);
			return open === -1 ? addTab("changes") : openTab(open);
		}
		case "JUMP_TO_TAB_1":
			return openTab(digit - 1);
		case "PREV_TAB":
			return openTab(wrap(workspace.activeTab - 1, tabs.length));
		case "NEXT_TAB":
			return openTab(wrap(workspace.activeTab + 1, tabs.length));
		case "SPLIT_RIGHT":
			return split("right", keymap === "mac" ? "chat" : "terminal");
		case "SPLIT_DOWN":
			return split("down");
		case "SPLIT_AUTO":
			return split(
				tab && parentDirection(tab.layout, tab.focusedPaneId) === "right"
					? "down"
					: "right",
			);
		case "CLOSE_PANE":
			return closePane();
		case "CLOSE_TAB":
			return closeTab();
		case "REOPEN_TAB": {
			const reopened = workspace.closed.at(-1);
			if (!reopened || tabs.length === MAX_TABS) return unchanged;
			return update({
				tabs: [...tabs, reopened],
				activeTab: tabs.length,
				closed: workspace.closed.slice(0, -1),
			});
		}
		default:
			return state.overlayBindingId === bindingId
				? unchanged
				: { ...state, overlayBindingId: bindingId };
	}
}
