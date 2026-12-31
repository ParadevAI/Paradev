import { afterEach, describe, expect, test } from "bun:test";
import type { DurableEnvelope, DurableEvent } from "@superset/chat/protocol";
import {
	type ChatRuntime,
	chatJournal,
	chatSyncState,
} from "@superset/chat-runtime";
import { createTestRuntime } from "@superset/chat-runtime/testing";
import { MAX_PUSH_EVENTS } from "@superset/trpc/chat-history-schema";
import { eq } from "drizzle-orm";
import type { ApiClient } from "../types";
import { createChatSync } from "./chatSync";

const CHAT = "00000000-0000-4000-8000-000000000001";
const OTHER_CHAT = "00000000-0000-4000-8000-000000000002";
const WORKSPACE = "00000000-0000-4000-8000-0000000000aa";

type PushInput = {
	sessionId: string;
	workspaceId: string;
	events: { seq: number }[];
};

const runtimes: ChatRuntime[] = [];

afterEach(async () => {
	await Promise.all(runtimes.splice(0).map((runtime) => runtime.dispose()));
});

function setup(
	options: {
		reject?: (input: PushInput) => boolean;
		rejectCode?: string;
		harnessSessionId?: string;
	} = {},
) {
	const reject = options.reject ?? (() => false);
	const appended: DurableEnvelope[] = [];
	const runtime = createTestRuntime({ onAppend: (e) => appended.push(e) });
	runtimes.push(runtime);
	const pushes: PushInput[] = [];
	const held: { until: Promise<void> | null } = { until: null };
	const api = {
		chatHistory: {
			push: {
				mutate: async (input: PushInput) => {
					if (held.until) await held.until;
					if (reject(input)) {
						throw Object.assign(new Error("rejected"), {
							data: { code: options.rejectCode ?? "BAD_REQUEST" },
						});
					}
					pushes.push(input);
					return { ackedSeq: input.events.at(-1)?.seq ?? 0 };
				},
			},
		},
	} as unknown as ApiClient;
	const timers: (() => void)[] = [];
	const delays: number[] = [];
	const clock = { now: 0 };
	const sync = createChatSync({
		runtime: () => runtime,
		api,
		schedule: (run, ms) => {
			timers.push(run);
			delays.push(ms);
			return () => {};
		},
		now: () => clock.now,
	});
	const open = (sessionId: string) =>
		runtime.journal.open({
			sessionId,
			scopeId: WORKSPACE,
			harness: "fake",
			harnessSessionId: options.harnessSessionId,
		});
	open(CHAT);
	const say = (id: string, sessionId = CHAT) =>
		runtime.journal.append(sessionId, {
			type: "item",
			turnId: "t",
			item: { id, kind: "agent_message", text: id, startedAtMs: 0 },
		});
	const turn = (status: "running" | "completed", usage = 0) =>
		runtime.journal.append(CHAT, {
			type: "turn",
			turn: {
				id: "t",
				status,
				startedAtMs: 0,
				usage: { inputTokens: usage, cachedInputTokens: 0, outputTokens: 0 },
			},
		});
	const tool = (id: string, status: "running" | "completed") =>
		runtime.journal.append(CHAT, {
			type: "item",
			turnId: "t",
			item: {
				id,
				kind: "tool_call",
				title: id,
				toolKind: "read",
				toolName: "Read",
				status,
				content: [],
				startedAtMs: 0,
			},
		});
	const note = () => {
		for (const envelope of appended.splice(0)) sync.noteAppend(envelope);
	};
	const runNext = async () => {
		delays.shift();
		await timers.shift()?.();
		await Bun.sleep(0);
	};
	return {
		runtime,
		sync,
		pushes,
		say,
		turn,
		tool,
		open,
		note,
		runNext,
		timers,
		delays,
		clock,
		held,
		appended,
	};
}

const seqs = (pushes: PushInput[]) =>
	pushes.map((push) => push.events.map((e) => e.seq));

describe("createChatSync", () => {
	test("pushes only what was not pushed before", async () => {
		const { sync, pushes, say } = setup();
		say("a");
		say("b");
		await sync.syncSession(CHAT);
		say("c");
		await sync.syncSession(CHAT);
		expect(pushes.map((push) => push.events.map((e) => e.seq))).toEqual([
			[1, 2],
			[3],
		]);
		expect(pushes[0]?.workspaceId).toBe(WORKSPACE);
	});

	test("a started sync writes a chat only when a turn starts or ends", async () => {
		const { sync, pushes, say, turn, timers, appended } = setup();
		sync.start();
		await timers.shift()?.();
		const flush = async () => {
			for (const envelope of appended.splice(0)) sync.noteAppend(envelope);
			await timers.shift()?.();
			await Bun.sleep(0);
		};
		turn("running");
		say("a");
		await flush();
		say("b");
		turn("running", 10);
		await flush();
		turn("completed", 10);
		await flush();
		expect(pushes.map((push) => push.events.map((e) => e.seq))).toEqual([
			[1, 2],
			[3, 4, 5],
		]);
	});

	test("finished tool calls push a running chat at most once per checkpoint gap", async () => {
		const { sync, pushes, turn, tool, note, runNext, delays, clock } = setup();
		sync.setCheckpointGap(3_000);
		sync.start();
		await runNext();
		turn("running");
		note();
		await runNext();

		clock.now = 1_000;
		tool("x", "running");
		tool("x", "completed");
		tool("y", "completed");
		note();
		expect(delays).toEqual([2_000]);

		clock.now = 3_000;
		await runNext();
		await runNext();
		expect(seqs(pushes)).toEqual([[1], [2, 3, 4]]);
	});

	test("without a checkpoint gap a finished tool call waits for the turn to end", async () => {
		const { sync, pushes, turn, tool, note, runNext, timers } = setup();
		sync.start();
		await runNext();
		turn("running");
		note();
		await runNext();
		tool("x", "completed");
		note();
		expect(timers).toHaveLength(0);
		expect(seqs(pushes)).toEqual([[1]]);
	});

	test("a tool call that finishes while a push is in flight waits a whole gap", async () => {
		const { sync, pushes, turn, tool, note, runNext, delays, clock, held } =
			setup();
		sync.setCheckpointGap(3_000);
		sync.start();
		await runNext();
		turn("running");
		note();
		await runNext();

		clock.now = 5_000;
		tool("x", "completed");
		note();
		let release = () => {};
		held.until = new Promise((resolve) => {
			release = resolve;
		});
		await runNext();
		tool("y", "completed");
		note();
		held.until = null;
		release();
		await Bun.sleep(0);
		expect(seqs(pushes)).toEqual([[1], [2]]);
		expect(delays).toEqual([3_000]);

		clock.now = 8_000;
		await runNext();
		await runNext();
		expect(seqs(pushes)).toEqual([[1], [2], [3]]);
	});

	test("a push made meanwhile moves a waiting checkpoint back", async () => {
		const { sync, pushes, turn, tool, note, runNext, delays, clock } = setup();
		sync.setCheckpointGap(3_000);
		sync.start();
		await runNext();
		turn("running");
		note();
		await runNext();

		clock.now = 1_000;
		tool("x", "completed");
		note();
		clock.now = 2_500;
		await sync.syncSession(CHAT);
		clock.now = 3_000;
		await runNext();
		expect(delays).toEqual([2_500]);
		expect(seqs(pushes)).toEqual([[1], [2]]);
	});

	test("a waiting checkpoint does nothing once the API drops the gap", async () => {
		const { sync, pushes, turn, tool, note, runNext, timers, clock } = setup();
		sync.setCheckpointGap(3_000);
		sync.start();
		await runNext();
		turn("running");
		note();
		await runNext();

		clock.now = 1_000;
		tool("x", "completed");
		note();
		sync.setCheckpointGap(null);
		clock.now = 3_000;
		await runNext();
		expect(timers).toHaveLength(0);
		expect(seqs(pushes)).toEqual([[1]]);
	});

	test("an info notice waits for the next push", async () => {
		const { runtime, sync, note, runNext, timers } = setup();
		sync.setCheckpointGap(3_000);
		sync.start();
		await runNext();
		runtime.journal.append(CHAT, {
			type: "item",
			turnId: "t",
			item: { id: "n", kind: "notice", noticeKind: "info", startedAtMs: 0 },
		});
		note();
		expect(timers).toHaveLength(0);
	});

	test.each<[string, DurableEvent]>([
		[
			"asks its user something",
			{
				type: "item",
				turnId: "t",
				item: {
					id: "q",
					kind: "approval_request",
					targetItemId: null,
					title: "Run it?",
					status: "pending",
					startedAtMs: 0,
				},
			},
		],
		[
			"reports an error",
			{
				type: "item",
				turnId: "t",
				item: { id: "n", kind: "notice", noticeKind: "error", startedAtMs: 0 },
			},
		],
		[
			"changes status",
			{
				type: "session",
				session: { status: "awaiting_input", harness: "fake" },
			},
		],
	])("a chat that %s is pushed at once", async (_name, event) => {
		const { runtime, sync, pushes, note, runNext, delays } = setup();
		sync.setCheckpointGap(3_000);
		sync.start();
		await runNext();
		runtime.journal.append(CHAT, event);
		note();
		expect(delays).toEqual([0]);
		await runNext();
		expect(pushes).toHaveLength(1);
	});

	test("a started sync pushes chats a previous run left unpushed", () => {
		const { sync, pushes, say, timers } = setup();
		say("a");
		sync.start();
		timers.shift()?.();
		expect(pushes.flatMap((push) => push.events.map((e) => e.seq))).toEqual([
			1,
		]);
	});

	test("does nothing on a host with no chat database yet", async () => {
		const timers: (() => Promise<void> | void)[] = [];
		const sync = createChatSync({
			runtime: () => null,
			api: {} as ApiClient,
			schedule: (run) => {
				timers.push(run);
				return () => {};
			},
		});
		sync.start();
		await timers.shift()?.();
		await sync.syncSession(CHAT);
		expect(timers).toHaveLength(0);
	});

	test("skips an event the API always rejects and pushes the rest", async () => {
		const { sync, pushes, say } = setup({
			reject: (input) => input.events.some((e) => e.seq === 2),
		});
		say("a");
		say("b");
		say("c");
		await sync.syncSession(CHAT);
		expect(pushes.flatMap((push) => push.events.map((e) => e.seq))).toEqual([
			1, 3,
		]);
	});

	test("a damaged event does not hold back the full batch before it", async () => {
		const { runtime, sync, pushes, say } = setup();
		for (let i = 0; i <= MAX_PUSH_EVENTS; i++) say(`m${i}`);
		runtime.db
			.update(chatJournal)
			.set({ eventJson: "{" })
			.where(eq(chatJournal.seq, MAX_PUSH_EVENTS + 1))
			.run();
		await sync.syncSession(CHAT).catch(() => {});
		expect(seqs(pushes).flat()).toHaveLength(MAX_PUSH_EVENTS);
	});

	test("a chat the API cannot take as a whole is not marked pushed", async () => {
		const { runtime, sync, pushes, say } = setup({
			harnessSessionId: "h".repeat(500),
		});
		say("a");
		await sync.syncSession(CHAT);
		expect(pushes).toHaveLength(0);
		expect(runtime.db.select().from(chatSyncState).all()).toEqual([]);
	});

	test("a busy chat takes turns with the others", async () => {
		const { sync, pushes, say, open, timers } = setup();
		open(OTHER_CHAT);
		for (let index = 0; index < 501; index += 1) say(`a${index}`);
		say("b", OTHER_CHAT);
		sync.start();
		await timers.shift()?.();
		await new Promise((resolve) => setImmediate(resolve));
		const order = pushes.map((push) => push.sessionId);
		expect(order).toHaveLength(3);
		expect(order.indexOf(OTHER_CHAT)).toBeLessThan(order.lastIndexOf(CHAT));
	});

	test("a host that does not sync keeps pushing a chat it follows", async () => {
		const { sync, pushes, say, timers, appended } = setup();
		say("before");
		for (const envelope of appended.splice(0)) sync.noteAppend(envelope);
		expect(timers).toHaveLength(0);

		sync.follow(CHAT);
		say("during");
		for (const envelope of appended.splice(0)) sync.noteAppend(envelope);
		timers.shift()?.();
		await Bun.sleep(0);
		expect(pushes.flatMap((push) => push.events.map((e) => e.seq))).toEqual([
			1, 2,
		]);
	});

	test.each([
		"CONFLICT",
		"FORBIDDEN",
		"NOT_FOUND",
	])("stops following a chat once the API answers %s", async (code) => {
		let movedAway = false;
		const { sync, pushes, say, timers, appended } = setup({
			reject: () => movedAway,
			rejectCode: code,
		});
		sync.follow(CHAT);
		say("a");
		for (const envelope of appended.splice(0)) sync.noteAppend(envelope);
		timers.shift()?.();
		await Bun.sleep(0);
		expect(pushes).toHaveLength(1);

		movedAway = true;
		say("b");
		for (const envelope of appended.splice(0)) sync.noteAppend(envelope);
		timers.shift()?.();
		await Bun.sleep(0);

		say("c");
		for (const envelope of appended.splice(0)) sync.noteAppend(envelope);
		expect(timers).toHaveLength(0);
		expect(pushes).toHaveLength(1);
	});
});
