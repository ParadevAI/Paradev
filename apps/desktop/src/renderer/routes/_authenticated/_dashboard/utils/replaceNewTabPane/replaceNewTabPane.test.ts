import { describe, expect, test } from "bun:test";
import { createWorkspaceStore } from "@superset/panes";
import { replaceNewTabPane } from "./replaceNewTabPane";

type TestData = { number?: number };

const newTab = { kind: "new-tab", data: {} };
const getPaneKey = ({ kind }: { kind: string }) =>
	kind === "pull-request" ? kind : undefined;

function storeWithNewTab() {
	const store = createWorkspaceStore<TestData>({ getPaneKey });
	store.getState().addTab({ id: "tab", panes: [{ ...newTab, id: "new" }] });
	return store;
}

describe("replaceNewTabPane", () => {
	test("replaces the New Tab in place, even after a header click pinned it", () => {
		const store = storeWithNewTab();
		store.getState().setPanePinned({ paneId: "new", pinned: true });

		replaceNewTabPane(
			store,
			{ tabId: "tab", paneId: "new" },
			{ kind: "files", data: {} },
			getPaneKey,
		);

		const tab = store.getState().getTab("tab");
		expect(Object.values(tab?.panes ?? {}).map((pane) => pane.kind)).toEqual([
			"files",
		]);
	});

	test("a keyed pane already open is retargeted and the New Tab stays", () => {
		const store = storeWithNewTab();
		store.getState().addTab({
			id: "pr",
			panes: [
				{
					id: "pr-pane",
					kind: "pull-request",
					data: { number: 1 },
				},
			],
		});

		replaceNewTabPane(
			store,
			{ tabId: "tab", paneId: "new" },
			{ kind: "pull-request", data: { number: 2 } },
			getPaneKey,
		);

		const state = store.getState();
		expect(state.getPane("pr-pane")?.pane.data).toEqual({ number: 2 });
		expect(state.getPane("new")?.pane.kind).toBe("new-tab");
		expect(state.activeTabId).toBe("pr");
	});

	test("says when the New Tab is gone", () => {
		expect(
			replaceNewTabPane(
				storeWithNewTab(),
				{ tabId: "tab", paneId: "closed" },
				{ kind: "files", data: {} },
				getPaneKey,
			),
		).toBe(false);
	});
});
