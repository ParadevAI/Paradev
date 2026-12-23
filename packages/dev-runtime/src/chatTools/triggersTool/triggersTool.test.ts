import { expect, test } from "bun:test";
import type {
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import type { OwnTrigger } from "../../triggers/index.ts";
import { type TriggerActions, triggersExtension } from "./triggersTool.ts";

const WATCH: OwnTrigger = {
	id: "3f2a81c0-0000-4000-8000-000000000000",
	title: "Watch #support",
	instructions: "Tell the chat about new questions.",
	source: "Slack · Acme",
	event: "message_in_channel",
	config: { channels: "#support" },
	more: 0,
	today: 3,
	paused: false,
	here: true,
	madeBy: "you",
};

function triggersTool() {
	const calls: unknown[][] = [];
	const said =
		<T>(name: string, result: T) =>
		async (...args: unknown[]) => {
			calls.push([name, ...args]);
			return result;
		};
	const event = {
		id: "ab12cd34-0000-4000-8000-000000000000",
		at: "2026-12-22T09:14:00.000Z",
		trigger: WATCH.title,
		title: "How do I reset my password?",
		from: "Sam",
		outcome: "told" as const,
		note: "Sam cannot sign in",
	};
	const actions: TriggerActions = {
		apps: said("apps", { apps: [], notConnected: ["Linear"] }),
		list: said("list", {
			triggers: [WATCH],
			total: 1,
			nextOffset: null,
			taskUpdatesToday: 2,
		}),
		add: said("add", WATCH),
		update: said("update", WATCH),
		pause: said("pause", { ...WATCH, paused: true }),
		resume: said("resume", WATCH),
		remove: said("remove", undefined),
		events: said("events", { events: [event], nextOffset: 50 }),
		event: said("event", {
			...event,
			triggerId: WATCH.id,
			link: "https://acme.slack.com/p1",
			messageId: null,
			run: { status: "succeeded", startedAt: null, endedAt: null },
			content: null,
		}),
	};
	let tool: ToolDefinition | undefined;
	triggersExtension(actions)({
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

test("adds with the call's id, so a retried step does not add twice", async () => {
	const { run, calls } = triggersTool();
	const input = {
		app: "slack",
		event: "message_in_channel",
		config: { channels: "#support" },
		title: WATCH.title,
		instructions: WATCH.instructions,
	};
	expect(await run({ action: "add", ...input })).toStartWith("Added. ");
	expect(calls).toEqual([["add", input, "call-1"]]);
});

test("add says what is missing before it asks the API", async () => {
	const { run, calls } = triggersTool();
	expect(run({ action: "add" })).rejects.toThrow("app");
	expect(run({ action: "add", app: "slack" })).rejects.toThrow("title");
	expect(run({ action: "add", app: "slack", title: "Watch" })).rejects.toThrow(
		"instructions",
	);
	expect(calls).toEqual([]);
});

test("lists each trigger with its source and today's count, and Task updates", async () => {
	const text = await triggersTool().run({ action: "list" });
	expect(text).toContain("3f2a81c0  Watch #support (Slack · Acme, 3 today)");
	expect(text).toContain("tasks  Task updates");
});

test("reads the events of one trigger, and one event in full", async () => {
	const { run, calls } = triggersTool();
	expect(
		await run({ action: "events", id: "3f2a81c0", since: "7d", limit: 10 }),
	).toContain("from Sam, told the chat: Sam cannot sign in");
	expect(await run({ action: "event", id: "ab12cd34" })).toContain(
		"Link: https://acme.slack.com/p1",
	);
	expect(calls).toEqual([
		["events", { id: "3f2a81c0", since: "7d", limit: 10 }],
		["event", "ab12cd34"],
	]);
});

test("changes, pauses, resumes and removes by id, and refuses without one", async () => {
	const { run, calls } = triggersTool();
	await run({ action: "update", id: "t1", title: "Watch support" });
	for (const action of ["pause", "resume", "remove"])
		await run({ action, id: "t1" });
	expect(calls).toEqual([
		["update", "t1", { title: "Watch support" }, "call-1"],
		["pause", "t1", "call-1"],
		["resume", "t1", "call-1"],
		["remove", "t1", "call-1"],
	]);
	expect(run({ action: "pause" })).rejects.toThrow("id");
});
