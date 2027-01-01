import { expect, test } from "bun:test";
import type { BackgroundTask } from "../../protocol/envelope";
import type { ToolCall } from "../../protocol/items";
import { foregroundSubagents, runningBackgroundTasks } from "./backgroundTasks";

const task = (
	id: string,
	overrides: Partial<BackgroundTask> = {},
): BackgroundTask => ({
	id,
	kind: "subagent",
	name: id,
	canStop: true,
	startedAtMs: 1,
	...overrides,
});

const listed = (...tasks: BackgroundTask[]) =>
	runningBackgroundTasks(tasks).map((entry) => [entry.task.id, entry.nested]);

test("nested subagents count on their topmost running parent", () => {
	expect(
		listed(
			task("top"),
			task("child", { parentId: "top" }),
			task("grandchild", { parentId: "child" }),
			task("orphan", { parentId: "gone" }),
		),
	).toEqual([
		["top", 2],
		["orphan", 0],
	]);
});

test("a finished subagent is left out and its running child stands on its own", () => {
	expect(
		listed(
			task("done", { subagentStatus: "completed" }),
			task("child", { parentId: "done" }),
		),
	).toEqual([["child", 0]]);
});

test("a shell stays listed whatever parent or subagent status it carries", () => {
	expect(
		listed(
			task("explore"),
			task("dev", {
				kind: "process",
				parentId: "explore",
				subagentStatus: "idle",
			}),
		),
	).toEqual([
		["explore", 0],
		["dev", 0],
	]);
});

test("subagents that name each other as parent are both listed", () => {
	expect(
		listed(task("a", { parentId: "b" }), task("b", { parentId: "a" })),
	).toEqual([
		["a", 0],
		["b", 0],
	]);
});

const call = (id: string, subagent: boolean): ToolCall => ({
	kind: "tool_call",
	id,
	startedAtMs: 1,
	toolName: "Agent",
	toolKind: "other",
	title: id,
	status: "running",
	content: [],
	subagent,
});

const runningGroup = {
	turn: null,
	turnId: "t1",
	entries: [
		{ kind: "item" as const, item: call("review", true) },
		{
			kind: "tool_run" as const,
			items: [call("explore", true), call("shell", false)],
		},
	],
};

test("the running turn shows its own subagents until it waits on background work", () => {
	expect([...foregroundSubagents(runningGroup, false)]).toEqual([
		"review",
		"explore",
	]);
	expect([...foregroundSubagents(runningGroup, true)]).toEqual([]);
});
