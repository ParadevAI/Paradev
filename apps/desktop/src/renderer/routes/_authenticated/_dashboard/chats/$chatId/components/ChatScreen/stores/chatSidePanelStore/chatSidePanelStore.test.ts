import { beforeEach, expect, test } from "bun:test";
import type { SidePaneData } from "../../types";
import {
	DEFAULT_SIDE_PANEL_WIDTH,
	MIN_SIDE_PANEL_WIDTH,
	useChatSidePanelStore,
} from "./chatSidePanelStore";

const store = () => useChatSidePanelStore.getState();

beforeEach(() =>
	useChatSidePanelStore.setState({
		width: DEFAULT_SIDE_PANEL_WIDTH,
		chats: {},
	}),
);

const layout = (...panes: SidePaneData[]) => ({
	version: 1 as const,
	tabs: panes.map((data, index) => ({
		id: `tab-${index}`,
		createdAt: 0,
		activePaneId: `pane-${index}`,
		layout: { type: "pane" as const, paneId: `pane-${index}` },
		panes: {
			[`pane-${index}`]: { id: `pane-${index}`, kind: data.kind, data },
		},
	})),
	activeTabId: `tab-${panes.length - 1}`,
});

const keptOf = (key: string) =>
	JSON.parse(localStorage.getItem("chat-side-panel") ?? "{}").state.chats[key];

test("the panel is never narrower than its least width", () => {
	store().setWidth(100);
	expect(store().width).toBe(MIN_SIDE_PANEL_WIDTH);
	store().setWidth(512.4);
	expect(store().width).toBe(512);
});

test("each chat keeps its own tabs, and whether they are open", () => {
	store().setOpen("a", true);
	store().setLayout("b", layout({ kind: "tasks" }));
	expect(store().chats.a?.isOpen).toBe(true);
	expect(store().chats.a?.layout.tabs).toEqual([]);
	expect(store().chats.b?.isOpen).toBe(false);
	expect(store().chats.b?.layout.tabs).toHaveLength(1);
});

test("the tab of a message is not kept for the next start", () => {
	store().setLayout(
		"a",
		layout({ kind: "tasks" }, { kind: "message", messageId: "m1" }),
	);
	const kept = keptOf("a").layout;
	expect(kept.tabs.map(({ id }: { id: string }) => id)).toEqual(["tab-0"]);
	expect(kept.activeTabId).toBe("tab-0");
	expect(store().chats.a?.layout.tabs).toHaveLength(2);
});

test("a panel with only a message in it is closed at the next start", () => {
	store().setOpen("a", true);
	store().setLayout("a", layout({ kind: "message", messageId: "m1" }));
	expect(keptOf("a").isOpen).toBe(false);
	store().setLayout("a", layout({ kind: "tasks" }));
	expect(keptOf("a").isOpen).toBe(true);
});

test("of many tabs, the last ones are kept", () => {
	const tasks = Array.from({ length: 25 }, (_, index) => ({
		kind: "task" as const,
		taskId: `${index}`,
	}));
	store().setLayout("a", layout(...tasks));
	const { tabs, activeTabId } = keptOf("a").layout;
	expect(tabs).toHaveLength(20);
	expect(tabs.at(-1).id).toBe("tab-24");
	expect(activeTabId).toBe("tab-24");
});

test("only the chats used last are kept", () => {
	for (let index = 0; index <= 50; index++)
		store().setOpen(`chat-${index}`, true);
	expect(Object.keys(store().chats)).toHaveLength(50);
	expect(store().chats["chat-0"]).toBeUndefined();
	expect(store().chats["chat-50"]?.isOpen).toBe(true);
});
