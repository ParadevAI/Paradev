import { expect, test } from "bun:test";
import type { BackgroundTask } from "@superset/chat/protocol";
import { runningTasks } from "./runningTasks";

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

test("lists running work oldest first and leaves finished subagents out", () => {
	const tasks = runningTasks([
		task("explore", { startedAtMs: 20 }),
		task("done", { subagentStatus: "completed" }),
		task("dev-server", { kind: "process", startedAtMs: 10 }),
	]);
	expect(tasks.map((entry) => entry.id)).toEqual(["dev-server", "explore"]);
});
