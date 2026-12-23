import { expect, test } from "bun:test";
import type {
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import type { DevThread, StoppedThread } from "../../threads/index.ts";
import { type ThreadActions, threadsExtension } from "./threadsTool.ts";

const RENT: DevThread = {
	id: "3f2a81c0-0000-4000-8000-000000000000",
	title: "Pay the rent",
	state: "needs-you",
	about: "started by you",
	lastActiveAt: "2026-12-22T09:14:00.000Z",
	link: "https://app.test/chats/c1/threads/3f2a81c0",
};
const STOPPED: StoppedThread = {
	thread: RENT,
	runningTurns: 1,
	waitingTurns: 2,
	background: ["watch the bank"],
	closedQuestions: ["Which account?"],
	othersAtWork: ["Scout"],
	taskId: "t1",
};

function threadsTool(stopped = STOPPED) {
	const calls: unknown[][] = [];
	const said =
		<T>(name: string, result: T) =>
		async (...args: unknown[]) => {
			calls.push([name, ...args]);
			return result;
		};
	const actions: ThreadActions = {
		list: said("list", { threads: [RENT], total: 30, nextOffset: 1 }),
		read: said("read", {
			thread: RENT,
			messages: [
				{
					id: "ab12cd34-0000-4000-8000-000000000000",
					author: "Alice",
					text: "Pay it today",
					at: "2026-12-22T09:13:00.000Z",
				},
			],
			questions: [
				{
					title: "Which account?",
					parts: [{ title: "Which account?", options: ["Joint", "Mine"] }],
					for: "Alice",
				},
			],
		}),
		send: said("send", {
			thread: RENT,
			actedOnBy: "you",
			closedQuestions: ["Which account?"],
		}),
		start: said("start", {
			thread: RENT,
			actedOnBy: "you",
			closedQuestions: [],
		}),
		stop: said("stop", stopped),
		resume: said("resume", null),
	};
	let tool: ToolDefinition | undefined;
	threadsExtension(actions)({
		registerTool: (t: ToolDefinition) => void (tool = t),
	} as unknown as ExtensionAPI);
	const run = async (params: object) => {
		const result = await tool!.execute(
			"call-1",
			params as never,
			undefined,
			undefined,
			{} as never,
		);
		return (result.content[0] as { text: string }).text;
	};
	return { run, calls };
}

test("sends and starts with the call's id, so a retried step does not post twice", async () => {
	const { run, calls } = threadsTool();
	const sent = await run({ action: "send", id: "3f2a81c0", message: "Joint" });
	expect(sent).toContain('Closed its question: "Which account?".');
	expect(sent).toContain("You act on it there");
	expect(await run({ action: "start", message: "Pay it" })).toStartWith(
		"Started 3f2a81c0  Pay the rent",
	);
	expect(calls).toEqual([
		["send", "3f2a81c0", "Joint", "call-1"],
		["start", "Pay it", "call-1"],
	]);
});

test("lists with the filter and says how to page on; read shows the messages and what waits for whom", async () => {
	const { run, calls } = threadsTool();
	expect(await run({ action: "list", status: "needs-you", limit: 1 })).toBe(
		`3f2a81c0  Pay the rent (needs-you, started by you, last active 2026-12-22 09:14 UTC)\n  ${RENT.link}\n30 in all. More: offset 1`,
	);
	const read = await run({ action: "read", id: "3f2a81c0" });
	expect(read).toContain("2026-12-22 09:13 UTC Alice #ab12cd34: Pay it today");
	expect(read).toEndWith("Waits for Alice: Which account?\n  Joint | Mine");
	expect(calls).toEqual([
		["list", { status: "needs-you", limit: 1 }],
		["read", "3f2a81c0", {}],
	]);
});

test("stop says what ended, who still works there and that the task stays as it was", async () => {
	const said = await threadsTool().run({ action: "stop", id: "3f2a81c0" });
	expect(said).toContain(
		'What ended: 1 running turn, 2 waiting turns, background work ("watch the bank").',
	);
	expect(said).toContain("Still at work there: Scout.");
	expect(said).toContain("dev task update t1 --status todo");
	const nothing = await threadsTool({
		...STOPPED,
		runningTurns: 0,
		waitingTurns: 0,
		background: [],
		closedQuestions: [],
		othersAtWork: [],
	}).run({ action: "stop", id: "3f2a81c0" });
	expect(nothing).toStartWith("Nothing of yours ran or waited in 3f2a81c0");
	expect(nothing).not.toContain("dev task");
});

test("says what is missing before it calls anything", async () => {
	const { run, calls } = threadsTool();
	expect(run({ action: "stop" })).rejects.toThrow("Say which thread");
	expect(run({ action: "send", id: "3f2a81c0" })).rejects.toThrow(
		"Give a message to send",
	);
	expect(run({ action: "start", message: " " })).rejects.toThrow(
		"Give a message: what to work on",
	);
	expect(calls).toEqual([]);
});
