import { describe, expect, it } from "bun:test";
import type { Pane } from "@superset/panes";
import type { PaneViewerData } from "../../../../../../types";
import { restoreInSavedLayout } from "./restoreInSavedLayout";

const pane = {
	id: "pane-1",
	kind: "terminal",
	data: { terminalId: "terminal-1" },
} as Pane<PaneViewerData>;

describe("restoreInSavedLayout", () => {
	it("puts the terminal back once and leaves a layout that has it alone", () => {
		const terminal = { terminalId: "terminal-1", pane, slot: null };

		const restored = restoreInSavedLayout(undefined, terminal);

		expect(restored?.tabs).toHaveLength(1);
		expect(Object.keys(restored?.tabs[0]?.panes ?? {})).toEqual(["pane-1"]);
		expect(restoreInSavedLayout(restored ?? undefined, terminal)).toBeNull();
	});
});
