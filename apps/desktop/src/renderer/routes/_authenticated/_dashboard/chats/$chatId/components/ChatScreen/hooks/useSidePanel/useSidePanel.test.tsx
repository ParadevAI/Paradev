import { afterEach, beforeEach, expect, test } from "bun:test";
import type { SidePaneData } from "../../types";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useChatSidePanelStore } = await import(
	"../../stores/chatSidePanelStore"
);
const { isPreviewTab } = await import("../../utils/sidePanes");
const { useSidePanel } = await import("./useSidePanel");

beforeEach(() => useChatSidePanelStore.setState({ chats: {} }));
afterEach(cleanup);

const panelOf = (key: string) =>
	renderHook(() => useSidePanel({ key, chatId: key, enabled: true })).result;
const shown = ({ current }: ReturnType<typeof panelOf>) =>
	current.store
		.getState()
		.tabs.flatMap(({ panes }) => Object.values(panes).map(({ data }) => data));

const TASK_A: SidePaneData = { kind: "task", taskId: "a" };
const TASK_B: SidePaneData = { kind: "task", taskId: "b" };

test("opened with nothing in it, it shows a New Tab, and closing the last tab closes it", () => {
	const panel = panelOf("chat");
	expect(panel.current.mode).toBe("closed");
	act(() => panel.current.toggle());
	expect(shown(panel)).toEqual([{ kind: "new-tab" }]);
	expect(panel.current.inFront).toEqual([{ kind: "new-tab" }]);
	act(() => panel.current.closeFocused());
	expect(panel.current.isOpen).toBe(false);
	expect(panel.current.inFront).toEqual([]);
});

test("a task opens the panel, and the next one takes its place until its tab is pinned", () => {
	const panel = panelOf("chat");
	act(() => panel.current.openPane({ kind: "tasks" }));
	act(() => panel.current.openPane(TASK_A));
	act(() => panel.current.openPane(TASK_B));
	expect(panel.current.isOpen).toBe(true);
	expect(shown(panel)).toEqual([{ kind: "tasks" }, TASK_B]);
	const store = panel.current.store.getState();
	const preview = store.tabs.find(isPreviewTab);
	act(() =>
		store.setPanePinned({
			paneId: Object.keys(preview?.panes ?? {})[0] ?? "",
			pinned: true,
		}),
	);
	act(() => panel.current.openPane(TASK_A));
	expect(shown(panel)).toEqual([{ kind: "tasks" }, TASK_B, TASK_A]);
	act(() => panel.current.openPane({ kind: "tasks" }));
	expect(shown(panel)).toHaveLength(3);
	expect(panel.current.inFront).toEqual([{ kind: "tasks" }]);
});

test("a chat finds its tabs again", () => {
	const first = panelOf("chat");
	act(() => first.current.openPane({ kind: "plugins" }));
	cleanup();
	expect(shown(panelOf("other"))).toEqual([]);
	const again = panelOf("chat");
	expect(again.current.isOpen).toBe(true);
	expect(shown(again)).toEqual([{ kind: "plugins" }]);
});

test("closes the tabs of a deleted task", () => {
	const panel = panelOf("chat");
	act(() => panel.current.openPane({ kind: "tasks" }));
	act(() => panel.current.openPane(TASK_A));
	act(() =>
		panel.current.closePanes(
			(data) => data.kind === "task" && data.taskId === "a",
		),
	);
	expect(shown(panel)).toEqual([{ kind: "tasks" }]);
});

test("what comes to the front in the center ends full screen, and the panel stays", () => {
	const panel = panelOf("chat");
	act(() => panel.current.toggleFullScreen());
	expect(panel.current.mode).toBe("expanded");
	act(() => panel.current.uncoverChat());
	expect(panel.current.mode).toBe("open");
});
