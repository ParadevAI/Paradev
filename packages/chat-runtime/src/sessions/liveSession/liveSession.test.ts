import { describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	deriveQueuedPrompts,
	deriveTimeline,
	emptySnapshot,
	reduceMany,
} from "@superset/chat/core";
import type {
	DurableEnvelope,
	PromptSwitch,
	UserContent,
	UserMessage,
} from "@superset/chat/protocol";
import { isDurableEnvelope, wrapHiddenText } from "@superset/chat/protocol";
import type { ChatCheckpoints } from "../../checkpoints";
import { ClaudeAdapter } from "../../harness/claude/claudeAdapter";
import { FakeHarness, type FakeHarnessScript } from "../../harness/fake";
import type { ChatRuntime } from "../../index";
import {
	agentMessage,
	approvalRequest,
	toolCall,
	turn,
} from "../../testing/fixtures";
import { createTestRuntime } from "../../testing/testRuntime";
import {
	FAKE_HARNESS,
	fakeHarnessRegistry,
	journalEnvelopes,
	waitFor,
} from "../../testing/testUtils";

function startSession(script: FakeHarnessScript): {
	runtime: ChatRuntime;
	sessionId: string;
} {
	const { harnesses } = fakeHarnessRegistry(script);
	const runtime = createTestRuntime({ harnesses });
	const { sessionId } = runtime.commands.createSession({
		commandId: randomUUID(),
		scopeId: "workspace-1",
		harness: FAKE_HARNESS,
		cwd: "/tmp/workspace",
	});
	return { runtime, sessionId };
}

function startSessionWithAdapters(
	script: FakeHarnessScript,
	checkpoints?: ChatCheckpoints,
) {
	const { harnesses, adapters } = fakeHarnessRegistry(script);
	const runtime = createTestRuntime({ harnesses, checkpoints });
	const { sessionId } = runtime.commands.createSession({
		commandId: randomUUID(),
		scopeId: "workspace-1",
		harness: FAKE_HARNESS,
		cwd: "/tmp/workspace",
	});
	return { runtime, sessionId, adapters, harnesses };
}

function sendPrompt(
	runtime: ChatRuntime,
	sessionId: string,
	text: string,
	options: {
		snapshotWorktree?: boolean;
		steer?: { expectedTurnId: string };
		softSteer?: { expectedTurnId: string };
		startWith?: PromptSwitch;
	} = {},
) {
	return runtime.commands.prompt({
		commandId: randomUUID(),
		sessionId,
		clientId: `client-${text}`,
		content: [{ type: "text", text }],
		...options,
	});
}

function userMessages(envelopes: DurableEnvelope[]): {
	item: UserMessage;
	turnId: string;
}[] {
	const found: { item: UserMessage; turnId: string }[] = [];
	for (const envelope of envelopes) {
		const event = envelope.event;
		if (event.type !== "item" || event.item.kind !== "user_message") continue;
		found.push({ item: event.item as UserMessage, turnId: event.turnId });
	}
	return found;
}

function sessionStatuses(envelopes: DurableEnvelope[]): string[] {
	return envelopes
		.filter((envelope) => envelope.event.type === "session")
		.map((envelope) =>
			envelope.event.type === "session" ? envelope.event.session.status : "",
		);
}

const SINGLE_TURN: FakeHarnessScript = {
	turns: [
		[
			{ kind: "turn", turn: turn("t1") },
			{ kind: "item", item: agentMessage("a1", "done"), turnId: "t1" },
			{
				kind: "turn",
				turn: turn("t1", { status: "completed", completedAtMs: 2 }),
			},
			{ kind: "session", session: { status: "idle" } },
		],
	],
};

describe("LiveSession", () => {
	test("mints the user_message and re-attributes it to the adapter turn", async () => {
		const { runtime, sessionId } = startSession(SINGLE_TURN);
		const result = sendPrompt(runtime, sessionId, "hello");
		expect(result.queued).toBe(false);

		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");

		const envelopes = journalEnvelopes(runtime, sessionId);
		const prompts = userMessages(envelopes);
		expect(prompts).toHaveLength(2);
		expect(prompts[0]?.item.id).toBe(result.itemId);
		expect(prompts[0]?.item.queued).toBeUndefined();
		expect(prompts[0]?.turnId).not.toBe("t1");
		expect(prompts[1]).toMatchObject({
			turnId: "t1",
			item: { id: result.itemId, clientId: "client-hello" },
		});

		const snapshot = reduceMany(emptySnapshot(), envelopes);
		expect(snapshot.items.get(result.itemId)?.turnId).toBe("t1");
		expect(snapshot.items.size).toBe(2);
		expect(snapshot.session?.status).toBe("idle");
		await runtime.dispose();
	});

	test("closing a chat ends the background tasks that ran in its agent", async () => {
		const { runtime, sessionId } = startSession({
			start: [
				{
					kind: "session",
					session: {
						status: "idle",
						backgroundTasks: [
							{
								id: "b1",
								kind: "process",
								name: "bun run dev",
								canStop: true,
								startedAtMs: 1,
							},
						],
					},
				},
			],
			turns: [],
		});
		const tasks = () =>
			reduceMany(emptySnapshot(), journalEnvelopes(runtime, sessionId)).session
				?.backgroundTasks;
		await waitFor(() => tasks()?.length === 1);

		await runtime.commands.closeSession({ sessionId });
		expect(tasks()).toEqual([]);
		await runtime.dispose();
	});

	test("a slow close does not clear the tasks of the agent that took over the chat", async () => {
		const slowExit = Promise.withResolvers<void>();
		const withTask = (id: string) =>
			new FakeHarness({
				start: [
					{
						kind: "session",
						session: {
							status: "idle",
							backgroundTasks: [
								{
									id,
									kind: "process",
									name: "bun run dev",
									canStop: true,
									startedAtMs: 1,
								},
							],
						},
					},
				],
				turns: [],
			});
		const closing = withTask("old");
		const exit = closing.dispose.bind(closing);
		closing.dispose = () => slowExit.promise.then(exit);
		const agents = [closing, withTask("new")];
		const runtime = createTestRuntime({
			harnesses: new Map([
				[FAKE_HARNESS, () => agents.shift() ?? withTask("extra")],
			]),
		});
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		const taskIds = () =>
			reduceMany(
				emptySnapshot(),
				journalEnvelopes(runtime, sessionId),
			).session?.backgroundTasks?.map((task) => task.id);
		await waitFor(() => taskIds()?.[0] === "old");

		const closed = runtime.commands.closeSession({ sessionId });
		runtime.commands.continueSession({
			sessionId,
			cwd: "/tmp/workspace",
			harnessSessionId: "conversation-1",
		});
		await waitFor(() => taskIds()?.[0] === "new");
		slowExit.resolve();
		await closed;
		expect(taskIds()).toEqual(["new"]);
		await runtime.dispose();
	});

	test("a close that cannot write the journal still ends the agent", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			start: [
				{
					kind: "session",
					session: {
						status: "idle",
						backgroundTasks: [
							{
								id: "b1",
								kind: "process",
								name: "bun run dev",
								canStop: true,
								startedAtMs: 1,
							},
						],
					},
				},
			],
			turns: [],
		});
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
		const [adapter] = adapters;
		if (!adapter) throw new Error("no agent started");
		const dispose = spyOn(adapter, "dispose");
		runtime.db.run(
			"CREATE TRIGGER disk_full BEFORE INSERT ON chat_journal BEGIN SELECT RAISE(ABORT, 'disk full'); END",
		);

		await expect(
			runtime.commands.closeSession({ sessionId }),
		).rejects.toThrow();
		expect(dispose).toHaveBeenCalledTimes(1);
		runtime.db.run("DROP TRIGGER disk_full");
		await runtime.dispose();
	});

	test("sends a hidden part to the agent but keeps it off the user message", async () => {
		const { runtime, sessionId, adapters } =
			startSessionWithAdapters(SINGLE_TURN);
		const visible = { type: "text", text: "@mcp/linear list issues" } as const;
		const hint = { type: "text", text: "MCP context", hidden: true } as const;
		const result = runtime.commands.prompt({
			commandId: randomUUID(),
			sessionId,
			clientId: "client-hint",
			content: [visible, hint],
		});

		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");

		expect(adapters[0]?.prompted).toEqual([
			[visible, { type: "text", text: wrapHiddenText("MCP context") }],
		]);
		const prompts = userMessages(journalEnvelopes(runtime, sessionId));
		expect(prompts.map((prompt) => prompt.item.id)).toContain(result.itemId);
		for (const prompt of prompts)
			expect(prompt.item.content).toEqual([visible]);
		await runtime.dispose();
	});

	test("says so when a prompted turn ends without showing anything", async () => {
		const { runtime, sessionId } = startSession({
			start: [
				{ kind: "turn", turn: turn("t0") },
				{
					kind: "turn",
					turn: turn("t0", { status: "completed", completedAtMs: 1 }),
				},
			],
			turns: [
				[
					{ kind: "turn", turn: turn("t1") },
					{
						kind: "turn",
						turn: turn("t1", { status: "completed", completedAtMs: 2 }),
					},
					{ kind: "session", session: { status: "idle" } },
				],
			],
		});
		await waitFor(
			() => runtime.live.require(sessionId).turn?.status === "completed",
		);
		sendPrompt(runtime, sessionId, "hello");
		await waitFor(() => runtime.live.require(sessionId).turn?.id === "t1");
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");

		const notices = journalEnvelopes(runtime, sessionId).flatMap((envelope) =>
			envelope.event.type === "item" && envelope.event.item.kind === "notice"
				? [{ turnId: envelope.event.turnId, item: envelope.event.item }]
				: [],
		);
		expect(notices).toHaveLength(1);
		expect(notices[0]).toMatchObject({
			turnId: "t1",
			item: { noticeKind: "error" },
		});
		await runtime.dispose();
	});

	function gatedCheckpoints() {
		const calls: string[] = [];
		let release = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const checkpoints: ChatCheckpoints = {
			capture: async ({ cwd }) => {
				calls.push(`capture ${cwd}`);
				await gate;
				return "before-sha";
			},
			turnStarted: async ({ turnId, before }) => {
				calls.push(`started ${turnId} ${before}`);
			},
			turnSettled: async ({ turnId, anchor }) => {
				calls.push(
					`settled ${turnId} ${anchor ? `${anchor.harnessSessionId}/${anchor.itemId}` : "-"}`,
				);
			},
			changes: async () => null,
			undo: async () => ({ status: "refused", reason: "unsupported" }),
		};
		return { calls, release: () => release(), checkpoints };
	}

	test("holds a prompt until the worktree is snapshotted, and names the snapshot for its turn", async () => {
		const { harnesses } = fakeHarnessRegistry({
			start: [
				{
					kind: "session",
					session: { status: "idle", harnessSessionId: "h1" },
				},
			],
			turns: [
				[
					{ kind: "turn", turn: turn("t1") },
					{ kind: "item", item: toolCall("tc1"), turnId: "t1" },
					{ kind: "item", item: toolCall("tc2"), turnId: "t1" },
					{ kind: "item", item: agentMessage("a1", "done"), turnId: "t1" },
					{
						kind: "turn",
						turn: turn("t1", { status: "completed", completedAtMs: 2 }),
					},
					{ kind: "session", session: { status: "idle" } },
				],
			],
		});
		const { calls, release, checkpoints } = gatedCheckpoints();
		const runtime = createTestRuntime({ harnesses, checkpoints });
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		sendPrompt(runtime, sessionId, "hello", {
			snapshotWorktree: true,
		});

		await waitFor(() => calls.length === 1);
		expect(runtime.live.require(sessionId).turn).toBeNull();

		release();
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
		expect(calls).toEqual([
			"capture /tmp/workspace",
			"started t1 before-sha",
			"settled t1 h1/tc1",
		]);
		await runtime.dispose();
	});

	test("a prompt that does not ask for a snapshot goes to the agent at once, and its turn is still reported", async () => {
		const { harnesses } = fakeHarnessRegistry(SINGLE_TURN);
		const { calls, checkpoints } = gatedCheckpoints();
		const runtime = createTestRuntime({ harnesses, checkpoints });
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		sendPrompt(runtime, sessionId, "hello");

		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
		expect(calls).toEqual(["started t1 null", "settled t1 -"]);
		await runtime.dispose();
	});

	test("a prompt the agent turns down after its snapshot leaves the chat running", async () => {
		const { harnesses } = fakeHarnessRegistry({ turns: [] });
		const { release, checkpoints } = gatedCheckpoints();
		release();
		const runtime = createTestRuntime({ harnesses, checkpoints });
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		const result = sendPrompt(runtime, sessionId, "hello", {
			snapshotWorktree: true,
		});

		await waitFor(
			() =>
				snapshotOf(runtime, sessionId).items.get(result.itemId)?.item
					.discarded === true,
		);
		const envelopes = journalEnvelopes(runtime, sessionId);
		expect(sessionStatuses(envelopes)).not.toContain("dead");
		expect(
			envelopes.some(
				(envelope) =>
					envelope.event.type === "item" &&
					envelope.event.item.kind === "notice" &&
					envelope.event.item.text === "fake harness script exhausted",
			),
		).toBe(true);
		await runtime.dispose();
	});

	test("a prompt cancelled while the worktree is snapshotted never reaches the agent", async () => {
		const { harnesses } = fakeHarnessRegistry(SINGLE_TURN);
		const { calls, release, checkpoints } = gatedCheckpoints();
		const runtime = createTestRuntime({ harnesses, checkpoints });
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		const result = sendPrompt(runtime, sessionId, "hello", {
			snapshotWorktree: true,
		});
		await waitFor(() => calls.length === 1);

		runtime.live.require(sessionId).cancelTurn();
		release();
		await waitFor(
			() =>
				snapshotOf(runtime, sessionId).items.get(result.itemId)?.item
					.discarded === true,
		);

		expect(runtime.live.require(sessionId).turn).toBeNull();
		expect(calls).toEqual(["capture /tmp/workspace"]);
		await runtime.dispose();
	});

	test("a queued prompt is counted by the time it is published", async () => {
		const countsAtPublish: number[] = [];
		const { harnesses } = fakeHarnessRegistry({
			turns: [[{ kind: "turn", turn: turn("t1") }]],
		});
		const runtime = createTestRuntime({
			harnesses,
			observer: {
				started: () => {},
				stopped: () => {},
				published: (envelope, session) => {
					if (!isDurableEnvelope(envelope)) return;
					const { event } = envelope;
					if (
						event.type === "item" &&
						event.item.kind === "user_message" &&
						(event.item as UserMessage).queued
					) {
						countsAtPublish.push(session.queuedCount);
					}
				},
			},
		});
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		sendPrompt(runtime, sessionId, "first");
		sendPrompt(runtime, sessionId, "second");
		expect(countsAtPublish).toEqual([1]);
		await runtime.dispose();
	});

	test("queues a prompt while a turn runs and delivers it at the boundary", async () => {
		const { runtime, sessionId } = startSession({
			turns: [
				[
					{ kind: "turn", turn: turn("t1") },
					{
						kind: "turn",
						turn: turn("t1", { status: "completed", completedAtMs: 2 }),
					},
					{ kind: "session", session: { status: "idle" } },
				],
				[
					{ kind: "turn", turn: turn("t2") },
					{ kind: "item", item: agentMessage("a2", "second"), turnId: "t2" },
					{
						kind: "turn",
						turn: turn("t2", { status: "completed", completedAtMs: 4 }),
					},
					{ kind: "session", session: { status: "idle" } },
				],
			],
		});

		const first = sendPrompt(runtime, sessionId, "first");
		const second = sendPrompt(runtime, sessionId, "second");
		expect(first.queued).toBe(false);
		expect(second.queued).toBe(true);
		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(1);

		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");

		const envelopes = journalEnvelopes(runtime, sessionId);
		const queuedAppends = userMessages(envelopes).filter(
			(entry) => entry.item.id === second.itemId,
		);
		expect(queuedAppends[0]?.item.queued).toBe(true);
		expect(queuedAppends[0]?.turnId).not.toBe("t2");
		expect(queuedAppends.at(-1)?.item.queued).toBeUndefined();
		expect(queuedAppends.at(-1)?.turnId).toBe("t2");

		expect(sessionStatuses(envelopes)).toEqual(["starting", "running", "idle"]);

		const snapshot = reduceMany(emptySnapshot(), envelopes);
		expect(snapshot.items.get(second.itemId)?.turnId).toBe("t2");
		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(0);
		await runtime.dispose();
	});

	test("an optional question does not interrupt activity between queued prompts", async () => {
		const { runtime, sessionId } = startSession({
			turns: [
				[
					{ kind: "turn", turn: turn("t1") },
					{
						kind: "turn",
						turn: turn("t1", { status: "completed", completedAtMs: 2 }),
					},
					{
						kind: "session",
						session: { status: "awaiting_input", awaitingOptionalInput: true },
					},
				],
				[
					{ kind: "turn", turn: turn("t2") },
					{
						kind: "turn",
						turn: turn("t2", { status: "completed", completedAtMs: 4 }),
					},
					{ kind: "session", session: { status: "idle" } },
				],
			],
		});
		sendPrompt(runtime, sessionId, "first");
		sendPrompt(runtime, sessionId, "second");
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
		expect(sessionStatuses(journalEnvelopes(runtime, sessionId))).toEqual([
			"starting",
			"running",
			"idle",
		]);
		await runtime.dispose();
	});

	test("a queued prompt does not hide that the agent awaits input", async () => {
		const { runtime, sessionId } = startSession({
			start: [{ kind: "session", session: { status: "idle" } }],
			turns: [
				[
					{ kind: "turn", turn: turn("t1") },
					{ kind: "session", session: { status: "awaiting_input" } },
					{ kind: "item", item: approvalRequest("ap1"), turnId: "t1" },
				],
			],
		});
		sendPrompt(runtime, sessionId, "first");
		const second = sendPrompt(runtime, sessionId, "second");
		expect(second.queued).toBe(true);

		await waitForApproval(runtime, sessionId);
		expect(runtime.sessions.get(sessionId)?.status).toBe("awaiting_input");
		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(1);
		await runtime.dispose();
	});

	test("cancelTurn interrupts the turn, cancels tools and stales approvals", async () => {
		const { runtime, sessionId } = startSession({
			turns: [
				[
					{ kind: "turn", turn: turn("t1") },
					{ kind: "item", item: toolCall("c1"), turnId: "t1" },
					{ kind: "item", item: approvalRequest("ap1"), turnId: "t1" },
				],
			],
		});
		sendPrompt(runtime, sessionId, "run it");

		await waitFor(() =>
			journalEnvelopes(runtime, sessionId).some(
				(envelope) =>
					envelope.event.type === "item" && envelope.event.item.id === "ap1",
			),
		);

		runtime.commands.cancelTurn({
			commandId: randomUUID(),
			sessionId,
			turnId: "t1",
		});

		await waitFor(() => {
			const snapshot = reduceMany(
				emptySnapshot(),
				journalEnvelopes(runtime, sessionId),
			);
			return snapshot.turns.get("t1")?.status === "interrupted";
		});

		const snapshot = reduceMany(
			emptySnapshot(),
			journalEnvelopes(runtime, sessionId),
		);
		expect(snapshot.turns.get("t1")?.status).toBe("interrupted");
		expect(snapshot.items.get("c1")?.item).toMatchObject({
			status: "canceled",
		});
		expect(snapshot.items.get("ap1")?.item).toMatchObject({ status: "stale" });
		await runtime.dispose();
	});

	test("cancelTurn for a turn that is no longer running is a no-op", async () => {
		const { runtime, sessionId } = startSession(SINGLE_TURN);
		sendPrompt(runtime, sessionId, "hello");
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");

		const before = journalEnvelopes(runtime, sessionId).length;
		runtime.commands.cancelTurn({
			commandId: randomUUID(),
			sessionId,
			turnId: "some-other-turn",
		});
		expect(journalEnvelopes(runtime, sessionId)).toHaveLength(before);
		await runtime.dispose();
	});

	test.each([
		"snapshot",
		"adapter",
	])("a late Stop leaves the next prompt and queue alone during %s preparation", async (stage) => {
		const snapshotWorktree = stage === "snapshot";
		const { release, checkpoints } = gatedCheckpoints();
		const { runtime, sessionId, adapters } = startSessionWithAdapters(
			{ turns: [...SINGLE_TURN.turns, []] },
			checkpoints,
		);
		try {
			const adapter = adapters[0];
			if (!adapter) throw new Error("Missing adapter");
			let stops = 0;
			adapter.cancelTurn = () => {
				stops++;
			};
			sendPrompt(runtime, sessionId, "first");
			const second = sendPrompt(runtime, sessionId, "second", {
				snapshotWorktree,
			});
			sendPrompt(runtime, sessionId, "third");
			const live = runtime.live.require(sessionId);
			await waitFor(() => live.turn?.status === "completed");
			const pending = snapshotOf(runtime, sessionId).items.get(
				second.itemId,
			)?.turnId;
			if (!pending) throw new Error("Missing pending turn");
			live.cancelTurn("t1", true);
			expect(stops).toBe(0);
			expect(live.state.queuePaused).not.toBe(true);
			expect(live.queuedCount).toBe(1);
			live.cancelTurn(pending, true);
			expect(stops).toBe(snapshotWorktree ? 0 : 1);
			expect(live.state.queuePaused).toBe(true);
		} finally {
			release();
			await runtime.dispose();
		}
	});

	const GATED_THEN_QUICK: FakeHarnessScript = {
		turns: [
			[
				{ kind: "turn", turn: turn("t1") },
				{ kind: "item", item: approvalRequest("ap1"), turnId: "t1" },
			],
			[
				{ kind: "turn", turn: turn("t2") },
				{
					kind: "turn",
					turn: turn("t2", { status: "completed", completedAtMs: 4 }),
				},
				{ kind: "session", session: { status: "idle" } },
			],
			[
				{ kind: "turn", turn: turn("t3") },
				{
					kind: "turn",
					turn: turn("t3", { status: "completed", completedAtMs: 6 }),
				},
				{ kind: "session", session: { status: "idle" } },
			],
		],
	};

	async function waitForApproval(runtime: ChatRuntime, sessionId: string) {
		await waitFor(() =>
			journalEnvelopes(runtime, sessionId).some(
				(envelope) =>
					envelope.event.type === "item" && envelope.event.item.id === "ap1",
			),
		);
	}

	const STARTED: FakeHarnessScript["start"] = [
		{ kind: "session", session: { status: "idle" } },
	];

	const HELD_THEN_QUICK: FakeHarnessScript = {
		turns: [
			[
				{ kind: "turn", turn: turn("t1") },
				{ kind: "session", session: { awaitingBackground: true } },
				{ kind: "item", item: approvalRequest("ap1"), turnId: "t1" },
				{
					kind: "turn",
					turn: turn("t1", { status: "completed", completedAtMs: 2 }),
				},
				{
					kind: "session",
					session: { status: "idle", awaitingBackground: false },
				},
			],
			...GATED_THEN_QUICK.turns.slice(1),
		],
	};

	function snapshotOf(runtime: ChatRuntime, sessionId: string) {
		return reduceMany(emptySnapshot(), journalEnvelopes(runtime, sessionId));
	}

	function answerApproval(runtime: ChatRuntime, sessionId: string) {
		runtime.commands.respondToApproval({
			commandId: randomUUID(),
			sessionId,
			approvalId: "ap1",
			decision: { type: "accept" },
		});
	}

	test("a prompt that a turn the agent starts on its own overtakes while snapshotting waits for it", async () => {
		const { harnesses, adapters } = fakeHarnessRegistry({
			start: [
				{ kind: "session", session: { status: "idle" } },
				{ kind: "turn", turn: turn("agent-turn"), delayMs: 20 },
				{
					kind: "turn",
					turn: turn("agent-turn", { status: "completed", completedAtMs: 2 }),
					delayMs: 100,
				},
			],
			turns: SINGLE_TURN.turns,
		});
		const { release, checkpoints } = gatedCheckpoints();
		const runtime = createTestRuntime({ harnesses, checkpoints });
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		const result = sendPrompt(runtime, sessionId, "hello", {
			snapshotWorktree: true,
		});
		await waitFor(
			() => runtime.live.require(sessionId).turn?.id === "agent-turn",
		);

		release();
		await waitFor(() => runtime.live.require(sessionId).turn?.id === "t1");
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");

		expect(adapters[0]?.prompted).toHaveLength(1);
		expect(
			snapshotOf(runtime, sessionId).items.get(result.itemId)?.turnId,
		).toBe("t1");
		await runtime.dispose();
	});

	test("a prompt queued behind one being snapshotted waits for it when the agent ends a turn of its own", async () => {
		const answer = (id: string): FakeHarnessScript["turns"][number] => [
			{ kind: "turn", turn: turn(id) },
			{
				kind: "turn",
				turn: turn(id, { status: "completed", completedAtMs: 2 }),
			},
			{ kind: "session", session: { status: "idle" } },
		];
		const { harnesses, adapters } = fakeHarnessRegistry({
			start: [
				{ kind: "session", session: { status: "idle" } },
				{ kind: "turn", turn: turn("agent-turn"), delayMs: 20 },
				{
					kind: "turn",
					turn: turn("agent-turn", { status: "completed", completedAtMs: 2 }),
				},
			],
			turns: [answer("t1"), answer("t2")],
		});
		const { release, checkpoints } = gatedCheckpoints();
		const runtime = createTestRuntime({ harnesses, checkpoints });
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		sendPrompt(runtime, sessionId, "first", {
			snapshotWorktree: true,
		});
		sendPrompt(runtime, sessionId, "second", {
			snapshotWorktree: true,
		});
		await waitFor(() => {
			const current = runtime.live.require(sessionId).turn;
			return current?.id === "agent-turn" && current.status === "completed";
		});

		release();
		await waitFor(() => runtime.live.require(sessionId).turn?.id === "t2");
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");

		expect(
			adapters[0]?.prompted.map((content) =>
				content[0]?.type === "text" ? content[0].text : null,
			),
		).toEqual(["first", "second"]);
		await runtime.dispose();
	});

	test("closing a chat mid-turn still settles the turn's snapshot", async () => {
		const { harnesses } = fakeHarnessRegistry(HELD_THEN_QUICK);
		const { calls, release, checkpoints } = gatedCheckpoints();
		release();
		const runtime = createTestRuntime({ harnesses, checkpoints });
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		sendPrompt(runtime, sessionId, "hello", {
			snapshotWorktree: true,
		});
		await waitFor(
			() => runtime.live.require(sessionId).turn?.status === "running",
		);

		await runtime.live.dispose(sessionId);

		expect(calls).toContain("settled t1 -");
		await runtime.dispose();
	});

	test("refuses to undo a turn's files while any chat in that worktree is running", async () => {
		const { harnesses } = fakeHarnessRegistry(HELD_THEN_QUICK);
		const runtime = createTestRuntime({
			harnesses,
			checkpoints: {
				capture: async () => "before-sha",
				turnStarted: async () => {},
				turnSettled: async () => {},
				changes: async () => null,
				undo: async ({ paths }) => ({
					status: "undone",
					restored: paths,
					skipped: [],
				}),
			},
		});
		const create = () =>
			runtime.commands.createSession({
				commandId: randomUUID(),
				scopeId: "workspace-1",
				harness: FAKE_HARNESS,
				cwd: "/tmp/workspace",
			}).sessionId;
		const working = create();
		const idle = create();
		const undo = () =>
			runtime.commands.undoTurnFiles({
				commandId: randomUUID(),
				sessionId: idle,
				turnId: "t0",
				paths: ["a.ts"],
				cwd: "/tmp/workspace",
			});
		sendPrompt(runtime, working, "hello");
		await waitFor(
			() => runtime.live.require(working).turn?.status === "running",
		);

		expect(await undo()).toEqual({ status: "refused", reason: "busy" });
		answerApproval(runtime, working);
		await waitFor(() => runtime.sessions.get(working)?.status === "idle");
		expect(await undo()).toMatchObject({ status: "undone" });
		await runtime.dispose();
	});

	test("a plain prompt sent while the turn only waits on background work is queued, not steered", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			...HELD_THEN_QUICK,
			steer: true,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");

		expect(second.queued).toBe(true);
		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(1);
		expect(adapters[0]?.steered).toEqual([]);

		answerApproval(runtime, sessionId);

		await waitFor(
			() =>
				snapshotOf(runtime, sessionId).items.get(second.itemId)?.turnId ===
				"t2",
		);
		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(0);
		expect(adapters[0]?.steered).toEqual([]);
		expect(adapters[0]?.prompted).toHaveLength(2);
		await runtime.dispose();
	});

	test("a prompt sent with steer while the turn only waits on background work joins it", async () => {
		const { runtime, sessionId } = startSession({
			...HELD_THEN_QUICK,
			steer: true,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second", {
			steer: { expectedTurnId: "t1" },
		});

		expect(second.queued).toBe(false);
		const snapshot = snapshotOf(runtime, sessionId);
		expect(snapshot.items.get(second.itemId)?.turnId).toBe("t1");
		await runtime.dispose();
	});

	const lostConversation: FakeHarnessScript = {
		start: [
			{
				kind: "session",
				session: { status: "idle", harnessSessionId: "agent-1" },
			},
		],
		turns: [
			[
				{ kind: "turn", turn: turn("t1") },
				{
					kind: "turn",
					turn: turn("t1", {
						status: "failed",
						error: { kind: "session_lost", message: "Resource not found" },
					}),
				},
				{ kind: "session", session: { status: "dead" } },
			],
		],
	};

	test("a replay that combines text parts has only one copy of the unanswered request", async () => {
		const script = { ...lostConversation };
		const { runtime, sessionId } = startSessionWithAdapters(script);
		try {
			const content = [
				{ type: "text" as const, text: "fix " },
				{ type: "text" as const, text: "the test" },
			];
			runtime.commands.prompt({
				commandId: randomUUID(),
				sessionId,
				clientId: "client",
				content,
			});
			await waitFor(
				() => runtime.live.require(sessionId).state.status === "dead",
			);
			script.start = [
				{
					kind: "item",
					turnId: "history",
					item: {
						kind: "user_message",
						id: "replayed",
						startedAtMs: 1,
						content: [{ type: "text", text: "fix the test" }],
					},
				},
				...(lostConversation.start ?? []),
			];
			const next = runtime.commands.createSession({
				commandId: randomUUID(),
				scopeId: "workspace-1",
				harness: FAKE_HARNESS,
				cwd: "/tmp/workspace",
				resume: { harnessSessionId: "agent-1", replacesSessionId: sessionId },
			});
			await waitFor(
				() => runtime.live.require(next.sessionId).state.status === "idle",
			);
			const messages = [
				...snapshotOf(runtime, next.sessionId).items.values(),
			].filter(({ item }) => item.kind === "user_message");
			expect(messages).toMatchObject([
				{ turnId: "t1", item: { id: "replayed", content } },
			]);
		} finally {
			await runtime.dispose();
		}
	});

	test("a failed recovery leaves the queue with its source", async () => {
		const script = { ...lostConversation };
		const { runtime, sessionId } = startSessionWithAdapters(script);
		try {
			sendPrompt(runtime, sessionId, "first");
			sendPrompt(runtime, sessionId, "second");
			await waitFor(
				() => runtime.live.require(sessionId).state.status === "dead",
			);
			script.start = [{ kind: "session", session: { status: "dead" } }];
			const next = runtime.commands.createSession({
				commandId: randomUUID(),
				scopeId: "workspace-1",
				harness: FAKE_HARNESS,
				cwd: "/tmp/workspace",
				resume: { harnessSessionId: "agent-1", replacesSessionId: sessionId },
			});
			await waitFor(
				() => runtime.live.require(next.sessionId).state.status === "dead",
			);
			expect(deriveQueuedPrompts(snapshotOf(runtime, sessionId))).toHaveLength(
				1,
			);
			expect(
				deriveQueuedPrompts(snapshotOf(runtime, next.sessionId)),
			).toHaveLength(0);
		} finally {
			await runtime.dispose();
		}
	});

	test("a same-session resume restores the paused queue with its original item IDs", async () => {
		const { runtime, sessionId } = startSessionWithAdapters(lostConversation);
		try {
			sendPrompt(runtime, sessionId, "first");
			const next = sendPrompt(runtime, sessionId, "second");
			await waitFor(
				() => runtime.live.require(sessionId).state.status === "dead",
			);
			runtime.commands.continueSession({
				sessionId,
				cwd: "/tmp/workspace",
				harnessSessionId: "agent-1",
			});
			const reopened = runtime.live.require(sessionId);
			await waitFor(() => reopened.state.status === "idle");
			expect(reopened.queuedCount).toBe(1);
			expect(reopened.state.queuePausedByRecovery).toBe(true);
			reopened.removeQueued(next.itemId);
			expect(deriveQueuedPrompts(snapshotOf(runtime, sessionId))).toHaveLength(
				0,
			);
		} finally {
			await runtime.dispose();
		}
	});

	test.each([
		{ harnessSessionId: "different" },
		{ harnessSessionId: "agent-1", agentConfigId: "other" },
	])("a different conversation or account cannot inherit a lost chat's request or queue (%o)", async ({
		harnessSessionId,
		agentConfigId,
	}) => {
		const { runtime, sessionId } = startSessionWithAdapters(lostConversation);
		try {
			sendPrompt(runtime, sessionId, "first");
			sendPrompt(runtime, sessionId, "second");
			await waitFor(
				() => runtime.live.require(sessionId).state.status === "dead",
			);
			const other = runtime.commands.createSession({
				commandId: randomUUID(),
				scopeId: "workspace-1",
				harness: FAKE_HARNESS,
				cwd: "/tmp/workspace",
				agentConfigId,
				resume: { harnessSessionId, replacesSessionId: sessionId },
			});
			await waitFor(
				() => runtime.live.require(other.sessionId).state.status === "idle",
			);
			expect(
				userMessages(journalEnvelopes(runtime, other.sessionId)),
			).toHaveLength(0);
			expect(deriveQueuedPrompts(snapshotOf(runtime, sessionId))).toHaveLength(
				1,
			);
		} finally {
			await runtime.dispose();
		}
	});

	test("a replacement orders replay, the carried failure and prompts stopped before startup", async () => {
		const stopped = (id: string) => [
			{ kind: "turn" as const, turn: turn(id) },
			{
				kind: "turn" as const,
				turn: turn(id, { status: "interrupted", completedAtMs: 1 }),
			},
		];
		const { runtime, sessionId } = startSession({
			turns: [
				stopped("b"),
				[
					...stopped("a"),
					{
						kind: "item",
						item: agentMessage("reply", "old answer"),
						turnId: "history",
					},
					{ kind: "session", session: { status: "idle" } },
				],
			],
		});
		try {
			const live = runtime.live.require(sessionId);
			live.carryFailedTurn(
				turn("lost", { status: "failed", error: { message: "agent exited" } }),
			);
			sendPrompt(runtime, sessionId, "second");
			sendPrompt(runtime, sessionId, "third");
			await live.whenStarted();
			const timeline = deriveTimeline(snapshotOf(runtime, sessionId));
			expect(timeline.map((group) => group.turnId)).toEqual([
				"history",
				"lost",
				"b",
				"a",
			]);
			expect(timeline.at(-1)?.turn).toEqual(live.turn);
		} finally {
			await runtime.dispose();
		}
	});

	test.each([
		"launch",
		"query",
		"first read",
		"initialization",
	])("stopping a prompt before Claude fails at %s preserves the lost session's queue", async (failure) => {
		const { runtime, sessionId, harnesses } =
			startSessionWithAdapters(lostConversation);
		const launch = Promise.withResolvers<void>();
		const shutdown = Promise.withResolvers<void>();
		try {
			sendPrompt(runtime, sessionId, "first");
			sendPrompt(runtime, sessionId, "saved");
			await waitFor(
				() => runtime.live.require(sessionId).state.status === "dead",
			);
			harnesses.set(
				FAKE_HARNESS,
				() =>
					new ClaudeAdapter({
						launch: async () => {
							await launch.promise;
							if (failure === "launch") throw new Error(failure);
							return {};
						},
						query: () => {
							if (failure === "query") throw new Error(failure);
							return {
								initializationResult: async () => {
									if (failure === "initialization") throw new Error(failure);
									await shutdown.promise;
								},
								[Symbol.asyncIterator]: () => ({
									async next() {
										if (failure === "first read") throw new Error(failure);
										await shutdown.promise;
										return { done: true, value: undefined };
									},
								}),
							};
						},
					}),
			);
			const next = runtime.commands.createSession({
				commandId: randomUUID(),
				scopeId: "workspace-1",
				harness: FAKE_HARNESS,
				cwd: "/tmp/workspace",
				resume: { harnessSessionId: "agent-1", replacesSessionId: sessionId },
			});
			const replacement = runtime.live.require(next.sessionId);
			sendPrompt(runtime, next.sessionId, "cancel me");
			replacement.cancelTurn();
			await waitFor(() => replacement.turn?.status === "interrupted");
			launch.resolve();
			await waitFor(() => replacement.state.status === "dead");
			expect(await replacement.whenStarted()).toBe(false);
			expect(
				deriveQueuedPrompts(snapshotOf(runtime, sessionId)).map(
					(item) => item.content,
				),
			).toEqual([[{ type: "text", text: "saved" }]]);
		} finally {
			shutdown.resolve();
			await runtime.dispose();
		}
	});

	test("a lost conversation leaves unsent prompts queued for the replacement", async () => {
		const { runtime, sessionId, adapters } =
			startSessionWithAdapters(lostConversation);
		try {
			sendPrompt(runtime, sessionId, "first");
			sendPrompt(runtime, sessionId, "second");
			sendPrompt(runtime, sessionId, "third");
			await waitFor(
				() => runtime.live.require(sessionId).state.status === "dead",
			);
			await runtime.commands.closeSession({ sessionId });
			const snapshot = reduceMany(
				emptySnapshot(),
				journalEnvelopes(runtime, sessionId),
			);
			expect(
				deriveQueuedPrompts(snapshot).map((message) => message.content),
			).toEqual([
				[{ type: "text", text: "second" }],
				[{ type: "text", text: "third" }],
			]);
			expect(adapters[0]?.prompted).toHaveLength(1);
			expect(snapshot.session?.queueControls).toBe(false);
			const next = runtime.commands.createSession({
				commandId: randomUUID(),
				scopeId: "workspace-1",
				harness: FAKE_HARNESS,
				cwd: "/tmp/workspace",
				resume: { harnessSessionId: "agent-1", replacesSessionId: sessionId },
			});
			const replacement = runtime.live.require(next.sessionId);
			await waitFor(() => replacement.state.status !== "starting");
			expect(replacement.state).toMatchObject({
				queuePaused: true,
				queuePausedByRecovery: true,
				queuePausedByShutdown: false,
			});
			expect(replacement.queuedCount).toBe(2);
			expect(deriveQueuedPrompts(snapshotOf(runtime, sessionId))).toHaveLength(
				0,
			);
		} finally {
			await runtime.dispose();
		}
	});

	test("a prompt sent while the agent is working is queued, not steered", async () => {
		const { runtime, sessionId } = startSession({
			...GATED_THEN_QUICK,
			steer: true,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");

		expect(second.queued).toBe(true);
		await runtime.dispose();
	});

	test("prompts queued while the agent worked stay queued once it only waits on background work", async () => {
		const { runtime, sessionId } = startSession({
			turns: [
				[
					{ kind: "turn", turn: turn("t1") },
					{ kind: "item", item: approvalRequest("ap1"), turnId: "t1" },
					{ kind: "session", session: { awaitingBackground: true } },
					{ kind: "item", item: approvalRequest("ap2"), turnId: "t1" },
				],
			],
			steer: true,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");
		const third = sendPrompt(runtime, sessionId, "third");
		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(2);

		answerApproval(runtime, sessionId);

		await waitFor(
			() =>
				snapshotOf(runtime, sessionId).items.get("ap2")?.item.kind ===
				"approval_request",
		);
		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(2);
		expect(
			deriveQueuedPrompts(snapshotOf(runtime, sessionId)).map(
				(item) => item.id,
			),
		).toEqual([second.itemId, third.itemId]);
		await runtime.dispose();
	});

	test("a prompt sent with steer joins the running turn when the agent can steer", async () => {
		const { runtime, sessionId } = startSession({
			...GATED_THEN_QUICK,
			steer: true,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const steered = runtime.commands.prompt({
			commandId: randomUUID(),
			sessionId,
			clientId: "client-steered",
			content: [{ type: "text", text: "steered" }],
			steer: { expectedTurnId: "t1" },
		});

		expect(steered.queued).toBe(false);
		const snapshot = snapshotOf(runtime, sessionId);
		expect(snapshot.items.get(steered.itemId)?.turnId).toBe("t1");
		expect(snapshot.turns.get("t1")?.status).toBe("running");
		await runtime.dispose();
	});

	test("a prompt the agent does not take into the turn is queued", async () => {
		const { runtime, sessionId } = startSession({
			...HELD_THEN_QUICK,
			steer: false,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second", {
			steer: { expectedTurnId: "t1" },
		});

		await waitFor(() => runtime.sessions.get(sessionId)?.queuedCount === 1);
		expect(
			deriveQueuedPrompts(snapshotOf(runtime, sessionId)).map(
				(item) => item.id,
			),
		).toEqual([second.itemId]);
		await runtime.dispose();
	});

	test("a prompt the agent does not take into the turn still gets its snapshot once delivered", async () => {
		const { harnesses } = fakeHarnessRegistry({
			...HELD_THEN_QUICK,
			steer: false,
		});
		const { calls, release, checkpoints } = gatedCheckpoints();
		release();
		const runtime = createTestRuntime({ harnesses, checkpoints });
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		sendPrompt(runtime, sessionId, "first", { snapshotWorktree: true });
		await waitForApproval(runtime, sessionId);
		sendPrompt(runtime, sessionId, "second", {
			snapshotWorktree: true,
			steer: { expectedTurnId: "t1" },
		});
		await waitFor(() => runtime.sessions.get(sessionId)?.queuedCount === 1);

		answerApproval(runtime, sessionId);
		await waitFor(() => calls.includes("settled t2 -"));

		expect(calls).toEqual([
			"capture /tmp/workspace",
			"started t1 before-sha",
			"settled t1 -",
			"capture /tmp/workspace",
			"started t2 before-sha",
			"settled t2 -",
		]);
		await runtime.dispose();
	});

	test("steerQueuedPrompt joins the running turn when the agent can steer", async () => {
		const { runtime, sessionId } = startSession({
			...GATED_THEN_QUICK,
			steer: true,
		});
		sendPrompt(runtime, sessionId, "first");
		const second = sendPrompt(runtime, sessionId, "second");
		expect(second.queued).toBe(true);
		await waitForApproval(runtime, sessionId);

		runtime.commands.steerQueuedPrompt({
			commandId: randomUUID(),
			sessionId,
			itemId: second.itemId,
		});

		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(0);
		const snapshot = snapshotOf(runtime, sessionId);
		expect(snapshot.items.get(second.itemId)?.turnId).toBe("t1");
		expect(snapshot.turns.get("t1")?.status).toBe("running");
		await runtime.dispose();
	});

	test("a prompt with its own mode never joins the running turn and switches just before it runs", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			...GATED_THEN_QUICK,
			start: STARTED,
			steer: true,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const adapter = adapters[0];
		if (!adapter) throw new Error("no adapter");
		const promptsAtSwitch: number[] = [];
		const setMode = spyOn(adapter, "setMode").mockImplementation(async () => {
			promptsAtSwitch.push(adapter.prompted.length);
			return true;
		});

		const second = sendPrompt(runtime, sessionId, "second", {
			steer: { expectedTurnId: "t1" },
			startWith: { modeId: "plan" },
		});

		expect(second.queued).toBe(true);
		await waitFor(() => adapter.prompted.length === 2);
		expect(adapter.steered).toEqual([]);
		expect(setMode.mock.calls).toEqual([["plan"]]);
		expect(promptsAtSwitch).toEqual([1]);
		await runtime.dispose();
	});

	test("a prompt with its own mode sent without steer leaves the turn alone and switches again when it ends", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			...HELD_THEN_QUICK,
			start: STARTED,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const adapter = adapters[0];
		if (!adapter) throw new Error("no adapter");
		const switchedAfter: number[] = [];
		spyOn(adapter, "setMode").mockImplementation(async () => {
			switchedAfter.push(adapter.prompted.length);
			return true;
		});

		sendPrompt(runtime, sessionId, "second", {
			startWith: { modeId: "plan" },
		});

		const waiting = snapshotOf(runtime, sessionId);
		expect(waiting.turns.get("t1")?.status).toBe("running");
		expect(waiting.items.get("ap1")?.item).toMatchObject({ status: "pending" });
		expect(switchedAfter).toEqual([]);

		answerApproval(runtime, sessionId);
		await waitFor(() => adapter.prompted.length === 2);
		expect(switchedAfter).toEqual([1]);
		await runtime.dispose();
	});

	test("a prompt whose mode the agent refuses stays queued with its attachment until it can switch", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			...SINGLE_TURN,
			start: [{ kind: "session", session: { status: "idle" } }],
		});
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
		const adapter = adapters[0];
		if (!adapter) throw new Error("no adapter");
		const setMode = spyOn(adapter, "setMode").mockImplementation(
			async (modeId) => {
				await FakeHarness.prototype.setMode.call(adapter, modeId);
				await new Promise((resolve) => setTimeout(resolve, 1));
				return false;
			},
		);
		const content: UserContent[] = [
			{ type: "text", text: "fix auth" },
			{
				type: "attachment",
				attachmentId: "file-1",
				name: "auth.txt",
				mimeType: "text/plain",
			},
		];

		const { itemId } = runtime.commands.prompt({
			commandId: randomUUID(),
			sessionId,
			clientId: "client-plan",
			content,
			startWith: { modeId: "plan" },
		});

		await waitFor(() => runtime.sessions.get(sessionId)?.queuedCount === 1);
		expect(adapter.prompted).toEqual([]);
		const held = snapshotOf(runtime, sessionId);
		expect(held.session).toMatchObject({ status: "idle", queuePaused: true });
		expect(
			deriveQueuedPrompts(held).map((item) => [item.id, item.content]),
		).toEqual([[itemId, content]]);

		setMode.mockResolvedValue(true);
		runtime.commands.resumeQueue({ commandId: randomUUID(), sessionId });
		await waitFor(() => adapter.prompted.length === 1);
		expect(adapter.prompted).toEqual([content]);
		await runtime.dispose();
	});

	test("a steered prompt whose mode is refused does not stop the next message's turn", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			...GATED_THEN_QUICK,
			start: STARTED,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const adapter = adapters[0];
		if (!adapter) throw new Error("no adapter");
		spyOn(adapter, "setMode").mockResolvedValue(false);
		sendPrompt(runtime, sessionId, "second", {
			steer: { expectedTurnId: "t1" },
			startWith: { modeId: "plan" },
		});
		await waitFor(
			() => snapshotOf(runtime, sessionId).session?.queuePaused === true,
		);

		const cancelTurn = spyOn(adapter, "cancelTurn");
		sendPrompt(runtime, sessionId, "third");
		await waitFor(
			() =>
				snapshotOf(runtime, sessionId).turns.get("t2")?.status === "completed",
		);
		expect(cancelTurn).not.toHaveBeenCalled();
		await runtime.dispose();
	});

	test("a prompt with its own mode sent while the agent starts waits for it to take the mode", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			...SINGLE_TURN,
			start: [{ kind: "session", session: { status: "idle" }, delayMs: 20 }],
		});
		const adapter = adapters[0];
		if (!adapter) throw new Error("no adapter");
		const statuses: unknown[] = [];
		spyOn(adapter, "setMode").mockImplementation(async () => {
			const status = snapshotOf(runtime, sessionId).session?.status;
			statuses.push([status, adapter.prompted.length]);
			return status !== "starting";
		});
		sendPrompt(runtime, sessionId, "first", { startWith: { modeId: "plan" } });
		await waitFor(() => adapter.prompted.length === 1);
		expect(statuses).toEqual([
			["starting", 0],
			["running", 0],
		]);
		await runtime.dispose();
	});

	test("a queued prompt keeps its own mode when another session takes the queue over", async () => {
		const { runtime, sessionId } = startSessionWithAdapters({
			...GATED_THEN_QUICK,
			start: [
				{
					kind: "session",
					session: { status: "idle", harnessSessionId: "agent-1" },
				},
			],
		});
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		sendPrompt(runtime, sessionId, "second", {
			startWith: { modeId: "plan" },
		});
		const unfinished = runtime.live.require(sessionId).unfinished();
		if (!unfinished) throw new Error("nothing unfinished");

		const next = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-2",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		await waitFor(
			() => runtime.sessions.get(next.sessionId)?.status === "idle",
		);
		runtime.live
			.require(next.sessionId)
			.promptOnceStarted([], JSON.parse(JSON.stringify(unfinished.prompts)));

		expect(
			deriveQueuedPrompts(snapshotOf(runtime, next.sessionId)).map((item) => [
				item.content,
				item.startWith,
			]),
		).toEqual([[[{ type: "text", text: "second" }], { modeId: "plan" }]]);
		await runtime.dispose();
	});

	test("prompts the agent does not take into the turn are queued in send order", async () => {
		const { runtime, sessionId } = startSession({
			...HELD_THEN_QUICK,
			steer: false,
			steerDelayMs: 5,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second", {
			steer: { expectedTurnId: "t1" },
		});
		const third = sendPrompt(runtime, sessionId, "third", {
			steer: { expectedTurnId: "t1" },
		});

		await waitFor(() => runtime.sessions.get(sessionId)?.queuedCount === 2);
		expect(
			deriveQueuedPrompts(snapshotOf(runtime, sessionId)).map(
				(item) => item.id,
			),
		).toEqual([second.itemId, third.itemId]);
		await runtime.dispose();
	});

	test("a prompt sent after the turn ends does not overtake a pending steer", async () => {
		const { runtime, sessionId } = startSession({
			...HELD_THEN_QUICK,
			steer: false,
			steerDelayMs: 30,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second", {
			steer: { expectedTurnId: "t1" },
		});
		answerApproval(runtime, sessionId);
		await waitFor(
			() =>
				snapshotOf(runtime, sessionId).turns.get("t1")?.status === "completed",
		);
		const third = sendPrompt(runtime, sessionId, "third");
		expect(third.queued).toBe(true);

		await waitFor(
			() =>
				snapshotOf(runtime, sessionId).items.get(third.itemId)?.turnId === "t3",
		);
		expect(
			snapshotOf(runtime, sessionId).items.get(second.itemId)?.turnId,
		).toBe("t2");
		await runtime.dispose();
	});

	test("a prompt steered at a turn that is no longer running is queued, not steered", async () => {
		const { runtime, sessionId } = startSession({
			...GATED_THEN_QUICK,
			steer: true,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const late = runtime.commands.prompt({
			commandId: randomUUID(),
			sessionId,
			clientId: "client-late",
			content: [{ type: "text", text: "late" }],
			steer: { expectedTurnId: "t0" },
		});

		expect(late.queued).toBe(true);
		await runtime.dispose();
	});

	test("a queued prompt whose steer is refused still runs next", async () => {
		const { runtime, sessionId } = startSession({
			...GATED_THEN_QUICK,
			steer: false,
		});
		sendPrompt(runtime, sessionId, "first");
		const second = sendPrompt(runtime, sessionId, "second");
		const third = sendPrompt(runtime, sessionId, "third");
		await waitForApproval(runtime, sessionId);

		runtime.commands.steerQueuedPrompt({
			commandId: randomUUID(),
			sessionId,
			itemId: third.itemId,
		});

		await waitFor(
			() =>
				snapshotOf(runtime, sessionId).items.get(second.itemId)?.turnId ===
				"t3",
		);
		const snapshot = snapshotOf(runtime, sessionId);
		expect(snapshot.turns.get("t1")?.status).toBe("interrupted");
		expect(snapshot.items.get(third.itemId)?.turnId).toBe("t2");
		await runtime.dispose();
	});

	test("a queued successor waits for the selected steer to return", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			...HELD_THEN_QUICK,
			steer: false,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		sendPrompt(runtime, sessionId, "second");
		const third = sendPrompt(runtime, sessionId, "third");
		const adapter = adapters[0];
		if (!adapter) throw new Error("Missing adapter");
		adapter.steer = async () => {
			answerApproval(runtime, sessionId);
			await waitFor(
				() =>
					snapshotOf(runtime, sessionId).turns.get("t1")?.status ===
					"completed",
			);
			return false;
		};
		runtime.commands.steerQueuedPrompt({
			commandId: randomUUID(),
			sessionId,
			itemId: third.itemId,
		});
		await waitFor(() => adapter.prompted.length === 3);
		expect(adapter.prompted.slice(1)).toEqual([
			[{ type: "text", text: "third" }],
			[{ type: "text", text: "second" }],
		]);
		await runtime.dispose();
	});

	test("Stop keeps a selected queued prompt paused if the adapter gives it back", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			...HELD_THEN_QUICK,
			start: [
				{
					kind: "session",
					session: { status: "idle", harnessSessionId: "agent-1" },
				},
			],
			steer: false,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");
		const queued = sendPrompt(runtime, sessionId, "third");
		const adapter = adapters[0];
		if (!adapter) throw new Error("Missing adapter");
		let snapshot: ReturnType<typeof runtime.live.unfinished> = [];
		adapter.steer = async () => {
			runtime.commands.cancelTurn({
				commandId: randomUUID(),
				sessionId,
				turnId: "t1",
				pauseQueue: true,
			});
			snapshot = runtime.live.unfinished();
			return false;
		};

		runtime.commands.steerQueuedPrompt({
			commandId: randomUUID(),
			sessionId,
			itemId: queued.itemId,
		});
		await waitFor(
			() =>
				runtime.sessions.get(sessionId)?.queuedCount === 2 ||
				adapter.prompted.length > 1,
		);
		expect(adapter.prompted).toHaveLength(1);
		expect(snapshot[0]).toMatchObject({
			prompts: [],
			pausedPrompts: [
				[{ type: "text", text: "third" }],
				[{ type: "text", text: "second" }],
			],
		});
		expect(runtime.commands.getQueue({ sessionId })).toMatchObject({
			paused: true,
			prompts: [{ itemId: queued.itemId }, { itemId: second.itemId }],
		});
		runtime.commands.resumeQueue({ commandId: randomUUID(), sessionId });
		await waitFor(() => adapter.prompted.length === 3);
		expect(adapter.prompted[1]).toEqual([{ type: "text", text: "third" }]);
		await runtime.dispose();
	});

	test("a steer still waiting when the turn is stopped is not sent, and stays paused", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			...HELD_THEN_QUICK,
			steer: true,
			steerDelayMs: 20,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		sendPrompt(runtime, sessionId, "blocker", {
			steer: { expectedTurnId: "t1" },
		});
		const second = sendPrompt(runtime, sessionId, "second", {
			steer: { expectedTurnId: "t1" },
		});
		await waitFor(() => adapters[0]?.steered.length === 1);

		runtime.commands.cancelTurn({
			commandId: randomUUID(),
			sessionId,
			turnId: "t1",
			pauseQueue: true,
		});

		await waitFor(() => runtime.sessions.get(sessionId)?.queuedCount === 1);
		const snapshot = snapshotOf(runtime, sessionId);
		expect(snapshot.session?.queuePaused).toBe(true);
		expect(deriveQueuedPrompts(snapshot).map((item) => item.id)).toEqual([
			second.itemId,
		]);
		expect(adapters[0]?.steered).toEqual(["blocker"]);
		await runtime.dispose();
	});

	test("a prompt still being steered when the session stops is discarded", async () => {
		const { runtime, sessionId } = startSession({
			...HELD_THEN_QUICK,
			steer: true,
			steerDelayMs: 20,
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second", {
			steer: { expectedTurnId: "t1" },
		});

		await runtime.live.get(sessionId)?.dispose();
		expect(
			snapshotOf(runtime, sessionId).items.get(second.itemId)?.item,
		).toMatchObject({
			discarded: true,
		});
		await runtime.dispose();
	});

	test("removeQueuedPrompt drops a queued prompt so it never reaches the agent", async () => {
		const { runtime, sessionId } = startSession(GATED_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");
		const third = sendPrompt(runtime, sessionId, "third");

		runtime.commands.removeQueuedPrompt({
			commandId: randomUUID(),
			sessionId,
			itemId: second.itemId,
		});

		const snapshot = reduceMany(
			emptySnapshot(),
			journalEnvelopes(runtime, sessionId),
		);
		expect(snapshot.items.get(second.itemId)?.item).toMatchObject({
			discarded: true,
		});
		expect(deriveQueuedPrompts(snapshot).map((item) => item.id)).toEqual([
			third.itemId,
		]);
		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(1);
		await runtime.dispose();
	});

	test("a turn reported again does not deliver the next queued prompt early", async () => {
		const quick = (id: string, completedAtMs: number) => [
			{ kind: "turn" as const, turn: turn(id) },
			{
				kind: "turn" as const,
				turn: turn(id, { status: "completed", completedAtMs }),
				delayMs: 30,
			},
			{
				kind: "turn" as const,
				turn: turn(id, { status: "completed", completedAtMs }),
			},
			{ kind: "session" as const, session: { status: "idle" as const } },
		];
		const { runtime, sessionId } = startSession({
			turns: [quick("t1", 2), quick("t2", 4), quick("t3", 6)],
		});
		sendPrompt(runtime, sessionId, "first");
		const second = sendPrompt(runtime, sessionId, "second");
		const third = sendPrompt(runtime, sessionId, "third");

		await waitFor(
			() =>
				snapshotOf(runtime, sessionId).turns.get("t3")?.status === "completed",
		);
		const snapshot = snapshotOf(runtime, sessionId);
		expect(snapshot.items.get(second.itemId)?.turnId).toBe("t2");
		expect(snapshot.items.get(third.itemId)?.turnId).toBe("t3");
		await runtime.dispose();
	});

	test("updateQueuedPrompt rewrites a queued prompt without losing its place", async () => {
		const { runtime, sessionId } = startSession(GATED_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");
		const third = sendPrompt(runtime, sessionId, "third");

		runtime.commands.updateQueuedPrompt({
			commandId: randomUUID(),
			sessionId,
			itemId: second.itemId,
			content: [{ type: "text", text: "second, revised" }],
		});

		const snapshot = reduceMany(
			emptySnapshot(),
			journalEnvelopes(runtime, sessionId),
		);
		expect(snapshot.items.get(second.itemId)?.item).toMatchObject({
			queued: true,
			content: [{ type: "text", text: "second, revised" }],
		});
		expect(deriveQueuedPrompts(snapshot).map((item) => item.id)).toEqual([
			second.itemId,
			third.itemId,
		]);
		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(2);
		await runtime.dispose();
	});

	test("steerQueuedPrompt interrupts the turn and delivers that prompt next", async () => {
		const { runtime, sessionId } = startSession(GATED_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");
		const third = sendPrompt(runtime, sessionId, "third");

		runtime.commands.steerQueuedPrompt({
			commandId: randomUUID(),
			sessionId,
			itemId: third.itemId,
		});

		await waitFor(() => runtime.sessions.get(sessionId)?.queuedCount === 0);
		await waitFor(() => {
			const snapshot = reduceMany(
				emptySnapshot(),
				journalEnvelopes(runtime, sessionId),
			);
			return snapshot.items.get(second.itemId)?.turnId === "t3";
		});
		const snapshot = reduceMany(
			emptySnapshot(),
			journalEnvelopes(runtime, sessionId),
		);
		expect(snapshot.turns.get("t1")?.status).toBe("interrupted");
		expect(snapshot.items.get(third.itemId)?.turnId).toBe("t2");
		expect(snapshot.items.get(second.itemId)?.turnId).toBe("t3");
		await runtime.dispose();
	});

	test("the user's Stop pauses an active goal, and sending a queued prompt now does not", async () => {
		const { runtime, sessionId, adapters } = startSessionWithAdapters({
			...GATED_THEN_QUICK,
			start: [
				{
					kind: "session",
					session: {
						goal: {
							objective: "ship it",
							status: "active",
							actions: ["pause", "resume", "clear"],
						},
					},
				},
			],
		});
		const adapter = adapters[0];
		if (!adapter) throw new Error("Missing adapter");
		const controls: string[] = [];
		Object.assign(adapter, {
			controlGoal: async (action: string) => {
				controls.push(action);
				return true;
			},
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const live = runtime.live.require(sessionId);
		live.steerQueued(sendPrompt(runtime, sessionId, "second").itemId);
		expect(controls).toEqual([]);
		live.cancelTurn();
		expect(controls).toEqual(["pause"]);
		await runtime.dispose();
	});

	test("a soft steer the agent cannot take is queued and leaves the turn running", async () => {
		const { runtime, sessionId } = startSession(HELD_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);

		const second = sendPrompt(runtime, sessionId, "second", {
			softSteer: { expectedTurnId: "t1" },
		});

		expect(second.queued).toBe(true);
		answerApproval(runtime, sessionId);
		await waitFor(
			() =>
				snapshotOf(runtime, sessionId).items.get(second.itemId)?.turnId ===
				"t2",
		);
		expect(snapshotOf(runtime, sessionId).turns.get("t1")?.status).toBe(
			"completed",
		);
		await runtime.dispose();
	});

	test("a prompt sent with steer for the running turn interrupts it and runs next", async () => {
		const { runtime, sessionId } = startSession(GATED_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");
		const steered = runtime.commands.prompt({
			commandId: randomUUID(),
			sessionId,
			clientId: "client-steered",
			content: [{ type: "text", text: "steered" }],
			steer: { expectedTurnId: "t1" },
		});

		await waitFor(() => {
			const snapshot = reduceMany(
				emptySnapshot(),
				journalEnvelopes(runtime, sessionId),
			);
			return snapshot.items.get(second.itemId)?.turnId === "t3";
		});
		const snapshot = reduceMany(
			emptySnapshot(),
			journalEnvelopes(runtime, sessionId),
		);
		expect(snapshot.turns.get("t1")?.status).toBe("interrupted");
		expect(snapshot.items.get(steered.itemId)?.turnId).toBe("t2");
		await runtime.dispose();
	});

	test("a prompt sent with steer for a turn that is no longer running only queues", async () => {
		const { runtime, sessionId } = startSession(GATED_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		runtime.commands.prompt({
			commandId: randomUUID(),
			sessionId,
			clientId: "client-late",
			content: [{ type: "text", text: "late" }],
			steer: { expectedTurnId: "t0" },
		});

		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(1);
		const snapshot = reduceMany(
			emptySnapshot(),
			journalEnvelopes(runtime, sessionId),
		);
		expect(snapshot.turns.get("t1")?.status).toBe("running");
		await runtime.dispose();
	});

	test("steerQueuedPrompt between turns interrupts the turn that was about to start", async () => {
		const { runtime, sessionId } = startSession({
			turns: [
				[
					{ kind: "turn", turn: turn("t1") },
					{ kind: "item", item: approvalRequest("ap1"), turnId: "t1" },
					{
						kind: "turn",
						turn: turn("t1", { status: "completed", completedAtMs: 2 }),
					},
				],
				[
					{ kind: "turn", turn: turn("t2"), delayMs: 200 },
					{ kind: "item", item: approvalRequest("ap2"), turnId: "t2" },
				],
				[
					{ kind: "turn", turn: turn("t3") },
					{
						kind: "turn",
						turn: turn("t3", { status: "completed", completedAtMs: 6 }),
					},
					{ kind: "session", session: { status: "idle" } },
				],
			],
		});
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		sendPrompt(runtime, sessionId, "second");
		const third = sendPrompt(runtime, sessionId, "third");

		runtime.commands.respondToApproval({
			commandId: randomUUID(),
			sessionId,
			approvalId: "ap1",
			decision: { type: "accept" },
		});
		await waitFor(() =>
			journalEnvelopes(runtime, sessionId).some(
				(envelope) =>
					envelope.event.type === "turn" &&
					envelope.event.turn.id === "t1" &&
					envelope.event.turn.status === "completed",
			),
		);
		runtime.commands.steerQueuedPrompt({
			commandId: randomUUID(),
			sessionId,
			itemId: third.itemId,
		});

		await waitFor(() => {
			const snapshot = reduceMany(
				emptySnapshot(),
				journalEnvelopes(runtime, sessionId),
			);
			return snapshot.items.get(third.itemId)?.turnId === "t3";
		});
		const snapshot = reduceMany(
			emptySnapshot(),
			journalEnvelopes(runtime, sessionId),
		);
		expect(snapshot.turns.get("t2")?.status).toBe("interrupted");
		await runtime.dispose();
	});

	test("cancelTurn with pauseQueue pauses the queue until resumeQueue", async () => {
		const { runtime, sessionId } = startSession(GATED_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");

		runtime.commands.cancelTurn({
			commandId: randomUUID(),
			sessionId,
			turnId: "t1",
			pauseQueue: true,
		});
		const latest = () =>
			reduceMany(emptySnapshot(), journalEnvelopes(runtime, sessionId));
		await waitFor(() => latest().turns.get("t1")?.status === "interrupted");
		expect(latest().session?.queuePaused).toBe(true);
		expect(deriveQueuedPrompts(latest()).map((item) => item.id)).toEqual([
			second.itemId,
		]);
		expect(runtime.commands.getQueue({ sessionId })).toMatchObject({
			live: true,
			paused: true,
			prompts: [{ itemId: second.itemId, clientId: "client-second" }],
		});

		runtime.commands.resumeQueue({ commandId: randomUUID(), sessionId });
		await waitFor(() => latest().items.get(second.itemId)?.turnId === "t2");
		expect(latest().session?.queuePaused).toBe(false);
		expect(runtime.commands.getQueue({ sessionId })).toMatchObject({
			paused: false,
			prompts: [],
		});
		await runtime.dispose();
	});

	test("steerQueuedPrompt while paused sends that prompt, then resumes the queue", async () => {
		const { runtime, sessionId } = startSession(GATED_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");
		const third = sendPrompt(runtime, sessionId, "third");

		runtime.commands.cancelTurn({
			commandId: randomUUID(),
			sessionId,
			turnId: "t1",
			pauseQueue: true,
		});
		const latest = () =>
			reduceMany(emptySnapshot(), journalEnvelopes(runtime, sessionId));
		await waitFor(() => latest().turns.get("t1")?.status === "interrupted");

		runtime.commands.steerQueuedPrompt({
			commandId: randomUUID(),
			sessionId,
			itemId: third.itemId,
		});
		await waitFor(() => latest().items.get(third.itemId)?.turnId === "t2");
		expect(latest().session?.queuePaused).toBe(false);
		await waitFor(() => latest().items.get(second.itemId)?.turnId === "t3");
		await runtime.dispose();
	});

	test("cancelTurn without pauseQueue keeps sending the queue", async () => {
		const { runtime, sessionId } = startSession(GATED_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");

		runtime.commands.cancelTurn({
			commandId: randomUUID(),
			sessionId,
			turnId: "t1",
		});
		const latest = () =>
			reduceMany(emptySnapshot(), journalEnvelopes(runtime, sessionId));
		await waitFor(() => latest().items.get(second.itemId)?.turnId === "t2");
		expect(latest().session?.queuePaused).toBeUndefined();
		await runtime.dispose();
	});

	test("a pause right after Steer still sends the steered prompt", async () => {
		const { runtime, sessionId } = startSession(GATED_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		sendPrompt(runtime, sessionId, "second");
		const third = sendPrompt(runtime, sessionId, "third");

		runtime.commands.steerQueuedPrompt({
			commandId: randomUUID(),
			sessionId,
			itemId: third.itemId,
		});
		runtime.commands.cancelTurn({
			commandId: randomUUID(),
			sessionId,
			turnId: "t1",
			pauseQueue: true,
		});
		const latest = () =>
			reduceMany(emptySnapshot(), journalEnvelopes(runtime, sessionId));
		await waitFor(() => latest().items.get(third.itemId)?.turnId === "t2");
		await runtime.dispose();
	});

	test("closing the session discards the prompts still queued", async () => {
		const { runtime, sessionId } = startSession(GATED_THEN_QUICK);
		sendPrompt(runtime, sessionId, "first");
		await waitForApproval(runtime, sessionId);
		const second = sendPrompt(runtime, sessionId, "second");

		await runtime.commands.closeSession({ sessionId });
		const snapshot = reduceMany(
			emptySnapshot(),
			journalEnvelopes(runtime, sessionId),
		);
		expect(deriveQueuedPrompts(snapshot)).toEqual([]);
		expect(snapshot.items.get(second.itemId)?.item).toMatchObject({
			discarded: true,
		});
		await runtime.dispose();
	});

	test("an agent that dies mid-turn discards the queue instead of sending the next prompt", async () => {
		const { runtime, sessionId } = startSession({
			turns: [
				[
					{ kind: "turn", turn: turn("t1") },
					{
						kind: "turn",
						turn: turn("t1", { status: "failed", completedAtMs: 2 }),
						delayMs: 20,
					},
					{ kind: "session", session: { status: "dead" } },
				],
				[],
			],
		});
		sendPrompt(runtime, sessionId, "first");
		const second = sendPrompt(runtime, sessionId, "second");

		await waitFor(() =>
			sessionStatuses(journalEnvelopes(runtime, sessionId)).includes("dead"),
		);
		const envelopes = journalEnvelopes(runtime, sessionId);
		const snapshot = reduceMany(emptySnapshot(), envelopes);
		expect(sessionStatuses(envelopes).at(-1)).toBe("dead");
		expect(snapshot.items.get(second.itemId)?.item).toMatchObject({
			discarded: true,
		});
		await runtime.dispose();
	});

	test("queue commands reject a prompt that is not queued", async () => {
		const { runtime, sessionId } = startSession(SINGLE_TURN);
		expect(() =>
			runtime.commands.removeQueuedPrompt({
				commandId: randomUUID(),
				sessionId,
				itemId: "missing",
			}),
		).toThrow("prompt missing is not queued");
		await runtime.dispose();
	});

	test("clears awaitingTurn when a turn fails without first emitting running", async () => {
		const { runtime, sessionId } = startSession({
			turns: [
				[
					{
						kind: "turn",
						turn: turn("t1", {
							status: "failed",
							error: { message: "turn/start failed" },
							completedAtMs: 2,
						}),
					},
					{ kind: "session", session: { status: "idle" } },
				],
				[
					{ kind: "turn", turn: turn("t2") },
					{ kind: "item", item: agentMessage("a2", "recovered"), turnId: "t2" },
					{
						kind: "turn",
						turn: turn("t2", { status: "completed", completedAtMs: 4 }),
					},
					{ kind: "session", session: { status: "idle" } },
				],
			],
		});

		const first = sendPrompt(runtime, sessionId, "first");
		expect(first.queued).toBe(false);

		await waitFor(
			() => runtime.sessions.get(sessionId)?.status === "idle",
			500,
		);

		const second = sendPrompt(runtime, sessionId, "second");
		expect(second.queued).toBe(false);

		await waitFor(
			() =>
				journalEnvelopes(runtime, sessionId).some(
					(envelope) =>
						envelope.event.type === "item" && envelope.event.item.id === "a2",
				),
			500,
		);

		const prompts = userMessages(journalEnvelopes(runtime, sessionId));
		expect(
			prompts.some((p) => p.item.id === first.itemId && p.turnId === "t1"),
		).toBe(true);
		expect(
			prompts.some((p) => p.item.id === second.itemId && p.turnId === "t2"),
		).toBe(true);
		await runtime.dispose();
	});

	test.each([
		["a late failure of an earlier turn", turn("t1", { status: "failed" })],
		["a completed history turn", turn("h1", { status: "completed" })],
	])("%s does not take the waiting prompt", async (_name, stray) => {
		const { runtime, sessionId } = startSession({
			turns: [
				...SINGLE_TURN.turns,
				[
					{ kind: "turn", turn: stray },
					{ kind: "turn", turn: turn("t2") },
					{ kind: "item", item: agentMessage("a2", "done"), turnId: "t2" },
					{
						kind: "turn",
						turn: turn("t2", { status: "completed", completedAtMs: 4 }),
					},
					{ kind: "session", session: { status: "idle" } },
				],
			],
		});
		sendPrompt(runtime, sessionId, "first");
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
		const second = sendPrompt(runtime, sessionId, "second");
		await waitFor(() => {
			const current = runtime.live.require(sessionId).turn;
			return current?.id === "t2" && current.status === "completed";
		});

		const turnIds = userMessages(journalEnvelopes(runtime, sessionId))
			.filter((prompt) => prompt.item.id === second.itemId)
			.map((prompt) => prompt.turnId);
		expect(turnIds).toHaveLength(2);
		expect(turnIds).not.toContain(stray.id);
		expect(turnIds[1]).toBe("t2");
		await runtime.dispose();
	});

	test("a queued prompt whose turn fails to start leaves the session idle", async () => {
		const { runtime, sessionId } = startSession({
			turns: [
				...SINGLE_TURN.turns,
				[{ kind: "turn", turn: turn("t2", { status: "failed" }) }],
			],
		});
		sendPrompt(runtime, sessionId, "first");
		expect(sendPrompt(runtime, sessionId, "second").queued).toBe(true);
		await waitFor(() => runtime.live.require(sessionId).turn?.id === "t2");

		const live = runtime.live.require(sessionId);
		expect(live.busy).toBe(false);
		expect(live.state.status).toBe("idle");
		await runtime.dispose();
	});
});
