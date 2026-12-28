import { expect, test } from "bun:test";
import { initialPanel, panelAfterTask, toggledInfo } from "./chatPanel";

test("the chat's header opens the side panel on its home, and closes it", () => {
	expect(toggledInfo(null)).toEqual({ kind: "info", page: "home" });
	expect(toggledInfo({ kind: "info", page: "tasks" })).toBeNull();
	expect(toggledInfo({ kind: "page", slug: "q3-plan" })).toEqual({
		kind: "info",
		page: "home",
	});
});

test("a task's way back is the chat's Tasks", () => {
	expect(panelAfterTask()).toEqual({ kind: "info", page: "tasks" });
});

test("a chat opened on a task shows that task", () => {
	expect(initialPanel("t1")).toEqual({ kind: "task", id: "t1" });
	expect(initialPanel(undefined)).toBeNull();
});
