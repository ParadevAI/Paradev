import { expect, test } from "bun:test";
import type { TurnGroup } from "@superset/chat/core";
import type {
	BackgroundTask,
	SessionState,
	ToolCall,
} from "@superset/chat/protocol";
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

const session = (
	backgroundTasks: BackgroundTask[],
	overrides: Partial<SessionState> = {},
): SessionState => ({
	status: "running",
	harness: "claude",
	backgroundTasks,
	...overrides,
});

const review: ToolCall = {
	kind: "tool_call",
	id: "review",
	startedAtMs: 1,
	title: "Review the change",
	toolKind: "other",
	toolName: "Agent",
	status: "running",
	content: [],
	subagent: true,
};

const runningGroup: TurnGroup = {
	turn: null,
	turnId: "t1",
	entries: [{ kind: "item", item: review }],
};

const ids = (tasks: { id: string }[]) => tasks.map(({ id }) => id);

test("lists running work oldest first and leaves finished subagents out", () => {
	const tasks = runningTasks(
		session([
			task("explore", { startedAtMs: 20 }),
			task("done", { subagentStatus: "completed" }),
			task("dev-server", { kind: "process", startedAtMs: 10 }),
		]),
		undefined,
	);
	expect(ids(tasks)).toEqual(["dev-server", "explore"]);
});

test("a subagent the running turn waits on is listed only once the turn waits on background work", () => {
	const tasks = [task("review"), task("dev-server", { kind: "process" })];
	expect(ids(runningTasks(session(tasks), runningGroup))).toEqual([
		"dev-server",
	]);
	expect(
		ids(
			runningTasks(session(tasks, { awaitingBackground: true }), runningGroup),
		),
	).toEqual(["review", "dev-server"]);
});
