import { afterEach, describe, expect, test } from "bun:test";
import { createWorkspaceStore } from "@superset/panes";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useOpenNewTabWhenRightPaneOpensEmpty } = await import(
	"./useOpenNewTabWhenRightPaneOpensEmpty"
);

afterEach(cleanup);

const newTab = { kind: "new-tab", data: {} };

const kinds = (store: ReturnType<typeof createWorkspaceStore<object>>) =>
	store
		.getState()
		.tabs.flatMap((tab) => Object.values(tab.panes).map((pane) => pane.kind));

describe("useOpenNewTabWhenRightPaneOpensEmpty", () => {
	test("opening an empty pane adds one New Tab; emptying an open pane does not", () => {
		const store = createWorkspaceStore<object>();
		const props = { store, newTab, isOpen: false, enabled: false };
		const hook = renderHook(
			(current: typeof props) => useOpenNewTabWhenRightPaneOpensEmpty(current),
			{ initialProps: props },
		);

		hook.rerender({ ...props, isOpen: true });
		expect(kinds(store)).toEqual([]);

		hook.rerender({ ...props, isOpen: true, enabled: true });
		expect(kinds(store)).toEqual(["new-tab"]);

		act(() => store.getState().removeTab(store.getState().tabs[0]?.id ?? ""));
		hook.rerender({ ...props, isOpen: true, enabled: true });
		expect(kinds(store)).toEqual([]);

		hook.rerender({ ...props, isOpen: false, enabled: true });
		hook.rerender({ ...props, isOpen: true, enabled: true });
		expect(kinds(store)).toEqual(["new-tab"]);
	});

	test("an open with a tab already placed adds nothing", () => {
		const store = createWorkspaceStore<object>();
		store.getState().addTab({
			panes: [{ kind: "files", data: {} }],
		});
		renderHook(() =>
			useOpenNewTabWhenRightPaneOpensEmpty({
				store,
				newTab,
				isOpen: true,
				enabled: true,
			}),
		);
		expect(kinds(store)).toEqual(["files"]);
	});
});
