import { expect, test } from "bun:test";
import type { BackgroundTask } from "../../protocol/envelope";
import { runningBackgroundTasks } from "./backgroundTasks";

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
