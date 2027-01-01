import { describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { deriveTimeline, emptySnapshot, reduceMany } from "@superset/chat/core";
import { type UserMessage, wrapHiddenText } from "@superset/chat/protocol";
import type { FakeHarnessScript } from "../../harness/fake";
import { FakeHarness } from "../../harness/fake";
import type { ChatRuntime } from "../../index";
import type { LiveSession } from "../../sessions/liveSession";
import { SubagentItems } from "../../stream";
import { agentMessage, turn, userMessage } from "../../testing/fixtures";
import { createTestRuntime } from "../../testing/testRuntime";
import {
	FAKE_HARNESS,
	fakeHarnessRegistry,
	journalEnvelopes,
	waitFor,
} from "../../testing/testUtils";
import { sessionsTitled } from "./commands";

const SCRIPT: FakeHarnessScript = {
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

function newRuntime(): { runtime: ChatRuntime; adapterCount: () => number } {
	const { harnesses, adapters } = fakeHarnessRegistry(SCRIPT);
	return {
		runtime: createTestRuntime({ harnesses }),
		adapterCount: () => adapters.length,
	};
}

function createSession(runtime: ChatRuntime, scopeId = "workspace-1") {
	return runtime.commands.createSession({
		commandId: randomUUID(),
		scopeId,
		harness: FAKE_HARNESS,
		cwd: "/tmp/workspace",
	});
}

function rewindTranscript(): Parameters<LiveSession["seed"]>[0] {
	return [
		{ type: "turn", turn: turn("t1") },
		{ type: "item", item: userMessage("u1", "first"), turnId: "t1" },
		{
			type: "item",
			item: { ...agentMessage("a1", "done"), agentMessageId: "msg_1" },
			turnId: "t1",
		},
		{
			type: "turn",
			turn: turn("t1", { status: "completed", completedAtMs: 2 }),
		},
		{ type: "turn", turn: turn("t2", { startedAtMs: 3 }) },
		{ type: "item", item: userMessage("u2", "second"), turnId: "t2" },
		{
			type: "turn",
			turn: turn("t2", {
				status: "completed",
				startedAtMs: 3,
				completedAtMs: 4,
			}),
		},
	];
}

function forkingRuntime({
	availableModes,
	onStart,
	taken,
}: {
	availableModes: string[];
	onStart?: (modeId: string | undefined) => void;
	taken?: string;
}) {
	class ForkingHarness extends FakeHarness {
		override start(options: Parameters<FakeHarness["start"]>[0]) {
			onStart?.(options.modeId);
			return super.start(options);
		}
		canFork() {
			return true;
		}
		async startSelections() {
			return taken ? { modeId: taken } : {};
		}
	}
	return createTestRuntime({
		harnesses: new Map([
			[
				FAKE_HARNESS,
				(options) =>
					new ForkingHarness({
						...SCRIPT,
						start: [
							...["one", "two"].map((text) => ({
								kind: "item" as const,
								item: userMessage(text, text),
								turnId: text,
							})),
							{
								kind: "session",
								session: {
									status: "idle",
									modeId: options.modeId ?? "bypassPermissions",
									availableModes: availableModes.map((id) => ({
										id,
										label: id,
									})),
									harnessSessionId: options.fork
										? "agent-copy"
										: (options.resume?.harnessSessionId ?? "agent-source"),
								},
							},
						],
					}),
			],
		]),
	});
}

function failingForkRuntime() {
	class FailingForkHarness extends FakeHarness {
		override start(options: Parameters<FakeHarness["start"]>[0]) {
			if (!options.fork) return super.start(options);
			return (async function* () {
				yield {
					kind: "session" as const,
					session: { status: "dead" as const },
				};
			})();
		}
		canFork() {
			return true;
		}
	}
	const runtime = createTestRuntime({
		harnesses: new Map([
			[
				FAKE_HARNESS,
				() =>
					new FailingForkHarness({
						...SCRIPT,
						start: [
							{
								kind: "session",
								session: { status: "idle", harnessSessionId: "agent-source" },
							},
						],
					}),
			],
		]),
	});
	const source = createSession(runtime);
	return { runtime, source };
}

describe("chat commands", () => {
	test("createSession takes the caller's id when it is free, and a fresh one when it is taken", async () => {
		const { runtime } = newRuntime();
		const sessionId = randomUUID();
		const create = () =>
			runtime.commands.createSession({
				commandId: randomUUID(),
				scopeId: "workspace-1",
				harness: FAKE_HARNESS,
				cwd: "/tmp/workspace",
				sessionId,
			});
		expect(create().sessionId).toBe(sessionId);
		const taken = runtime.commands.getSession({ sessionId }).session;

		const retried = create().sessionId;
		expect(retried).not.toBe(sessionId);
		expect(runtime.commands.getSession({ sessionId }).session).toEqual(taken);
		await runtime.dispose();
	});

	test("closeSession reports the session's workspace once its agent stops", async () => {
		const { harnesses } = fakeHarnessRegistry(SCRIPT);
		const scopes: string[] = [];
		const runtime = createTestRuntime({
			harnesses,
			onSessionChanged: ({ scopeId }) => {
				scopes.push(scopeId);
			},
		});
		const created = createSession(runtime, "workspace-2");
		scopes.length = 0;

		await runtime.commands.closeSession({ sessionId: created.sessionId });
		await runtime.commands.closeSession({ sessionId: created.sessionId });

		expect(scopes).toEqual(["workspace-2"]);
		await runtime.dispose();
	});

	test("closeSession records whether a person closed the chat", async () => {
		const { runtime } = newRuntime();
		const byUser = createSession(runtime);
		const internal = createSession(runtime);
		await runtime.commands.closeSession({
			sessionId: byUser.sessionId,
			userClosed: true,
		});
		await runtime.commands.closeSession({ sessionId: internal.sessionId });
		const listed = runtime.commands.listSessions({ scopeId: "workspace-1" });
		expect(
			listed.find((row) => row.sessionId === byUser.sessionId),
		).toMatchObject({ live: false, closedByUser: true });
		expect(
			listed.find((row) => row.sessionId === internal.sessionId),
		).toMatchObject({ live: false, closedByUser: false });
		await runtime.dispose();
	});

	test("closing a session drops its cached subagent tree", async () => {
		const forget = spyOn(SubagentItems.prototype, "forget");
		try {
			const { runtime } = newRuntime();
			const created = createSession(runtime);
			await runtime.commands.closeSession({ sessionId: created.sessionId });
			expect(forget).toHaveBeenCalledWith(created.sessionId);
			await runtime.dispose();
		} finally {
			forget.mockRestore();
		}
	});

	test("createSession opens a journal and starts the harness", async () => {
		const { runtime, adapterCount } = newRuntime();
		const created = createSession(runtime);

		expect(created.sessionId).toMatch(/^[0-9a-f-]{36}$/);
		expect(adapterCount()).toBe(1);
		expect(runtime.sessions.get(created.sessionId)).toMatchObject({
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			epoch: created.epoch,
		});
		await runtime.dispose();
	});

	test("a duplicate commandId replays the result instead of acting twice", async () => {
		const { runtime, adapterCount } = newRuntime();
		const commandId = randomUUID();
		const first = runtime.commands.createSession({
			commandId,
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		const second = runtime.commands.createSession({
			commandId,
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});

		expect(second).toEqual(first);
		expect(adapterCount()).toBe(1);
		expect(runtime.commands.listSessions({})).toHaveLength(1);

		const promptCommandId = randomUUID();
		const input = {
			commandId: promptCommandId,
			sessionId: first.sessionId,
			clientId: "client-1",
			content: [{ type: "text" as const, text: "hello" }],
		};
		const promptResult = runtime.commands.prompt(input);
		const retried = runtime.commands.prompt(input);
		expect(retried).toEqual(promptResult);

		await waitFor(
			() => runtime.sessions.get(first.sessionId)?.status === "idle",
		);
		const userMessages = journalEnvelopes(runtime, first.sessionId).filter(
			(envelope) =>
				envelope.event.type === "item" &&
				envelope.event.item.kind === "user_message",
		);
		expect(
			new Set(
				userMessages.map((envelope) =>
					envelope.event.type === "item" ? envelope.event.item.id : "",
				),
			).size,
		).toBe(1);
		await runtime.dispose();
	});

	test("rejects an unknown harness", async () => {
		const { runtime } = newRuntime();
		expect(() =>
			runtime.commands.createSession({
				commandId: randomUUID(),
				scopeId: "workspace-1",
				harness: "nope",
				cwd: "/tmp/workspace",
			}),
		).toThrow("unknown harness nope");
		await runtime.dispose();
	});

	test("rejects input that fails the protocol command schema", async () => {
		const { runtime } = newRuntime();
		const created = createSession(runtime);
		expect(() =>
			runtime.commands.prompt({
				commandId: "not-a-uuid",
				sessionId: created.sessionId,
				clientId: "client-1",
				content: [{ type: "text", text: "hi" }],
			}),
		).toThrow();
		expect(() =>
			runtime.commands.prompt({
				commandId: randomUUID(),
				sessionId: created.sessionId,
				clientId: "client-1",
				content: [],
			}),
		).toThrow();
		await runtime.dispose();
	});

	test("prompting a session that is not running throws", async () => {
		const { runtime } = newRuntime();
		expect(() =>
			runtime.commands.prompt({
				commandId: randomUUID(),
				sessionId: "missing",
				clientId: "client-1",
				content: [{ type: "text", text: "hi" }],
			}),
		).toThrow("chat session missing is not running");
		await runtime.dispose();
	});

	test("getSession returns the projection row and the current cursor", async () => {
		const { runtime } = newRuntime();
		const created = createSession(runtime);
		const result = runtime.commands.getSession({
			sessionId: created.sessionId,
		});

		expect(result.session).toMatchObject({ sessionId: created.sessionId });
		expect(result.cursor).toEqual({
			epoch: created.epoch,
			seq: runtime.journal.cursor(created.sessionId).seq,
		});
		expect(runtime.commands.getSession({ sessionId: "missing" })).toEqual({
			session: null,
			cursor: null,
			live: false,
		});
		// A running session reports its process; the row alone cannot say so.
		expect(
			runtime.commands.getSession({ sessionId: created.sessionId }).live,
		).toBe(true);
		await runtime.dispose();
	});

	test("listSessions filters by workspace and honours the limit", async () => {
		const { runtime } = newRuntime();
		createSession(runtime, "workspace-1");
		createSession(runtime, "workspace-2");

		expect(runtime.commands.listSessions({})).toHaveLength(2);
		expect(
			runtime.commands.listSessions({ scopeId: "workspace-2" }),
		).toHaveLength(1);
		expect(runtime.commands.listSessions({ limit: 1 })).toHaveLength(1);
		await runtime.dispose();
	});

	test("a title query keeps matching sessions before the limit applies", () => {
		const rows = [
			{ sessionId: "a", title: "Fix the build" },
			{ sessionId: "b", title: null },
			{ sessionId: "c", title: "Release notes" },
			{ sessionId: "d", title: "fix flaky test" },
		];
		expect(sessionsTitled(rows, " FIX ").map((row) => row.sessionId)).toEqual([
			"a",
			"d",
		]);
		expect(sessionsTitled(rows, undefined)).toHaveLength(4);
		expect(sessionsTitled(rows, "")).toHaveLength(4);
	});

	test("lists a live chat waiting only for an optional answer as idle without changing its journal status", async () => {
		const { harnesses } = fakeHarnessRegistry({
			turns: [],
			start: [
				{
					kind: "session",
					session: { status: "awaiting_input", awaitingOptionalInput: true },
				},
			],
		});
		const runtime = createTestRuntime({ harnesses });
		const { sessionId } = createSession(runtime);
		await waitFor(
			() => runtime.sessions.get(sessionId)?.status === "awaiting_input",
		);
		expect(runtime.commands.listSessions({})[0]?.status).toBe("idle");
		expect(runtime.sessions.get(sessionId)?.status).toBe("awaiting_input");
		await runtime.dispose();
	});

	test("listSessions reports which sessions are live and their terminal", async () => {
		const { runtime } = newRuntime();
		const withTerminal = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
			terminalId: "terminal-1",
		});
		const closed = createSession(runtime);
		await runtime.commands.closeSession({ sessionId: closed.sessionId });

		const byId = new Map(
			runtime.commands
				.listSessions({})
				.map((session) => [session.sessionId, session]),
		);
		expect(byId.get(withTerminal.sessionId)).toMatchObject({
			live: true,
			terminalId: "terminal-1",
		});
		expect(byId.get(closed.sessionId)).toMatchObject({
			live: false,
			terminalId: null,
		});
		await runtime.dispose();
	});

	test("a session keeps its terminal after its harness stops", async () => {
		const { runtime } = newRuntime();
		const launched = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
			terminalId: "terminal-1",
		});
		await runtime.live.disposeAll();

		expect(
			runtime.commands
				.listSessions({})
				.find((session) => session.sessionId === launched.sessionId),
		).toMatchObject({
			live: false,
			terminalId: null,
			launchTerminalId: "terminal-1",
		});
		await runtime.dispose();
	});

	test("a closed session stays closed, and one stopped by shutdown does not", async () => {
		const { runtime } = newRuntime();
		const closed = createSession(runtime);
		const stopped = createSession(runtime);
		await runtime.commands.closeSession({ sessionId: closed.sessionId });
		await runtime.live.disposeAll();

		const byId = new Map(
			runtime.commands
				.listSessions({})
				.map((session) => [session.sessionId, session]),
		);
		expect(byId.get(closed.sessionId)?.closedAt).toBeNumber();
		expect(byId.get(stopped.sessionId)).toMatchObject({
			live: false,
			closedAt: null,
		});
		await runtime.dispose();
	});

	test("getItems pages the spine backwards", async () => {
		const { runtime } = newRuntime();
		const created = createSession(runtime);
		runtime.commands.prompt({
			commandId: randomUUID(),
			sessionId: created.sessionId,
			clientId: "client-1",
			content: [{ type: "text", text: "hello" }],
		});
		await waitFor(
			() => runtime.sessions.get(created.sessionId)?.status === "idle",
		);

		const newest = runtime.commands.getItems({
			sessionId: created.sessionId,
			limit: 2,
		});
		expect(newest.ok).toBe(true);
		if (!newest.ok) return;
		expect(newest.envelopes).toHaveLength(2);
		expect(newest.nextBefore).not.toBeNull();

		const older = runtime.commands.getItems({
			sessionId: created.sessionId,
			before: newest.nextBefore ?? undefined,
			limit: 2,
		});
		if (!older.ok) return;
		expect(older.envelopes.at(-1)?.cursor.seq).toBe(
			(newest.nextBefore?.seq ?? 0) - 1,
		);
		await runtime.dispose();
	});

	test("getOutline returns the whole session and getItemBodies its items by id", async () => {
		const { runtime } = newRuntime();
		const created = createSession(runtime);
		runtime.commands.prompt({
			commandId: randomUUID(),
			sessionId: created.sessionId,
			clientId: "client-1",
			content: [{ type: "text", text: "hello" }],
		});
		await waitFor(
			() => runtime.sessions.get(created.sessionId)?.status === "idle",
		);

		const outline = runtime.commands.getOutline({
			sessionId: created.sessionId,
		});
		expect(outline.ok).toBe(true);
		if (!outline.ok) return;
		expect(outline.outline.items.map(({ item }) => item.kind)).toEqual([
			"user_message",
			"agent_message",
		]);
		expect(outline.outline.turns.map((turn) => turn.id)).toEqual(["t1"]);
		expect(outline.outline.cursor).not.toBeNull();

		const bodies = runtime.commands.getItemBodies({
			sessionId: created.sessionId,
			itemIds: ["a1", "missing"],
		});
		expect(bodies.ok && bodies.items.map(({ item }) => item.id)).toEqual([
			"a1",
		]);
		expect(runtime.commands.getOutline({ sessionId: "missing" })).toEqual({
			ok: false,
			reset: "session_not_found",
		});
		await runtime.dispose();
	});

	test("rewindSession sends the edited message with the earlier conversation hidden in the same prompt", async () => {
		const later = Date.now() + 60_000;
		const scriptedTurn = (turnId: string, text: string) => [
			{ kind: "turn" as const, turn: turn(turnId, { startedAtMs: later }) },
			{
				kind: "item" as const,
				item: { ...agentMessage(`${turnId}-reply`, text), startedAtMs: later },
				turnId,
			},
			{
				kind: "turn" as const,
				turn: turn(turnId, {
					status: "completed",
					startedAtMs: later,
					completedAtMs: later,
				}),
			},
			{ kind: "session" as const, session: { status: "idle" as const } },
		];
		const scripts: FakeHarnessScript[] = [
			{ turns: [scriptedTurn("t1", "one"), scriptedTurn("t2", "two")] },
			{ turns: [scriptedTurn("t3", "got it")] },
		];
		let created = 0;
		const sent: unknown[] = [];
		class RecordingHarness extends FakeHarness {
			override prompt(content: Parameters<FakeHarness["prompt"]>[0]) {
				sent.push(content);
				return super.prompt(content);
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() => new RecordingHarness(scripts[created++] ?? { turns: [] }),
				],
			]),
		});
		const { sessionId } = createSession(runtime);
		const send = (text: string) =>
			runtime.commands.prompt({
				commandId: randomUUID(),
				sessionId,
				clientId: text,
				content: [{ type: "text", text }],
			});
		send("first");
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
		const second = send("second");
		await waitFor(
			() =>
				runtime.live.require(sessionId).turn?.id === "t2" &&
				runtime.live.require(sessionId).turn?.status === "completed",
		);

		const rewound = await runtime.commands.rewindSession({
			commandId: randomUUID(),
			sessionId,
			itemId: second.itemId,
			prompt: "second, edited",
			handoffPrompt: "earlier conversation",
			cwd: "/tmp/workspace",
		});
		await waitFor(
			() =>
				runtime.live.require(rewound.sessionId).turn?.status === "completed",
		);

		const envelopes = journalEnvelopes(runtime, rewound.sessionId);
		const shown = deriveTimeline(
			reduceMany(emptySnapshot(), envelopes),
		).flatMap((group) =>
			group.entries.flatMap((entry) =>
				entry.kind === "tool_run" ? entry.items : [entry.item],
			),
		);
		expect(
			shown.map((item) =>
				item.kind === "user_message"
					? (item as UserMessage).content[0]
					: item.id,
			),
		).toEqual([
			{ type: "text", text: "first" },
			"t1-reply",
			{ type: "text", text: "second, edited" },
			"t3-reply",
		]);
		expect(sent.at(-1)).toEqual([
			{ type: "text", text: wrapHiddenText("earlier conversation") },
			{ type: "text", text: "second, edited" },
		]);
		await runtime.dispose();
	});

	test("rewindSession copies what the chat showed, not Claude's reply to a stop", async () => {
		const later = Date.now() + 60_000;
		const reply = (turnId: string, text: string) => [
			{ kind: "turn" as const, turn: turn(turnId, { startedAtMs: later }) },
			{
				kind: "item" as const,
				item: { ...agentMessage(`${turnId}-reply`, text), startedAtMs: later },
				turnId,
			},
			{
				kind: "turn" as const,
				turn: turn(turnId, {
					status: "completed",
					startedAtMs: later,
					completedAtMs: later,
				}),
			},
			{ kind: "session" as const, session: { status: "idle" as const } },
		];
		const scripts: FakeHarnessScript[] = [
			{
				turns: [reply("t1", "No response requested."), reply("t2", "two")],
			},
			{ turns: [reply("t3", "got it")] },
		];
		let created = 0;
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					"claude-acp",
					() => new FakeHarness(scripts[created++] ?? { turns: [] }),
				],
			]),
		});
		const { sessionId } = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: "claude-acp",
			cwd: "/tmp/workspace",
		});
		const send = (text: string) =>
			runtime.commands.prompt({
				commandId: randomUUID(),
				sessionId,
				clientId: text,
				content: [{ type: "text", text }],
			});
		send("first");
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
		const second = send("second");
		await waitFor(
			() =>
				runtime.live.require(sessionId).turn?.id === "t2" &&
				runtime.live.require(sessionId).turn?.status === "completed",
		);

		const rewound = await runtime.commands.rewindSession({
			commandId: randomUUID(),
			sessionId,
			itemId: second.itemId,
			prompt: "second, edited",
			handoffPrompt: "earlier conversation",
			cwd: "/tmp/workspace",
		});

		await waitFor(
			() =>
				runtime.live.require(rewound.sessionId).turn?.status === "completed",
		);
		const copied = journalEnvelopes(runtime, rewound.sessionId).flatMap(
			(envelope) =>
				envelope.event.type === "item" ? [envelope.event.item.id] : [],
		);
		expect(copied).toHaveLength(4);
		expect(copied).not.toContain("t1-reply");
		await runtime.dispose();
	});

	test("rewindSession resumes an agent that can fork at a message, cut there, without a handoff", async () => {
		const later = Date.now() + 60_000;
		const reply = (turnId: string, messageId: string) => [
			{ kind: "turn" as const, turn: turn(turnId, { startedAtMs: later }) },
			{
				kind: "item" as const,
				item: {
					...agentMessage(`${turnId}-reply`, "done"),
					startedAtMs: later,
					agentMessageId: messageId,
				},
				turnId,
			},
			{
				kind: "turn" as const,
				turn: turn(turnId, {
					status: "completed",
					startedAtMs: later,
					completedAtMs: later,
				}),
			},
			{ kind: "session" as const, session: { status: "idle" as const } },
		];
		const cuts: (string | undefined)[] = [];
		const forks: unknown[] = [];
		const sent: unknown[] = [];
		class CuttingHarness extends FakeHarness {
			override start(options: Parameters<FakeHarness["start"]>[0]) {
				forks.push(options.fork);
				return super.start(options);
			}
			override prompt(content: Parameters<FakeHarness["prompt"]>[0]) {
				sent.push(content);
				return super.prompt(content);
			}
			canFork(cut?: { upToMessageId: string }) {
				cuts.push(cut?.upToMessageId);
				return true;
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new CuttingHarness({
							start: [
								{
									kind: "session",
									session: { status: "idle", harnessSessionId: "agent-source" },
								},
							],
							turns: [reply("t1", "msg_1"), reply("t2", "msg_2")],
						}),
				],
			]),
		});
		const { sessionId } = createSession(runtime);
		const send = (text: string) =>
			runtime.commands.prompt({
				commandId: randomUUID(),
				sessionId,
				clientId: text,
				content: [{ type: "text", text }],
			});
		send("first");
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
		const second = send("second");
		await waitFor(
			() =>
				runtime.live.require(sessionId).turn?.id === "t2" &&
				runtime.live.require(sessionId).turn?.status === "completed",
		);

		const request = {
			commandId: randomUUID(),
			sessionId,
			itemId: second.itemId,
			prompt: "second, edited",
			handoffPrompt: "earlier conversation",
			cwd: "/tmp/workspace",
		};
		const rewound = await runtime.commands.rewindSession(request);
		const retried = await runtime.commands.rewindSession(request);

		expect(retried.sessionId).toBe(rewound.sessionId);
		expect(cuts).toEqual(["msg_1"]);
		expect(forks.at(-1)).toEqual({
			harnessSessionId: "agent-source",
			cut: { upToMessageId: "msg_1" },
			quiet: true,
		});
		await waitFor(() => sent.length === 3);
		expect(sent.at(-1)).toEqual([{ type: "text", text: "second, edited" }]);
		const envelopes = journalEnvelopes(runtime, rewound.sessionId);
		expect(
			deriveTimeline(reduceMany(emptySnapshot(), envelopes)).map(
				(group) => group.turnId,
			),
		).toContain("t1");
		await runtime.dispose();
	});

	test("forkSession gives the branch the terminal it asks for, so the source keeps its own", async () => {
		class ForkingHarness extends FakeHarness {
			canFork() {
				return true;
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new ForkingHarness({
							...SCRIPT,
							start: [
								{
									kind: "session",
									session: { status: "idle", harnessSessionId: "agent-source" },
								},
							],
						}),
				],
			]),
		});
		const source = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
			terminalId: "terminal-source",
		});

		const forked = await runtime.commands.forkSession({
			commandId: randomUUID(),
			sessionId: source.sessionId,
			cwd: "/tmp/workspace",
			terminalId: "terminal-branch",
		});

		expect(forked).not.toBeNull();
		expect(runtime.live.require(forked?.sessionId ?? "").terminalId).toBe(
			"terminal-branch",
		);
		expect(runtime.live.require(source.sessionId).terminalId).toBe(
			"terminal-source",
		);
		await runtime.dispose();
	});

	test("forkSession without a terminal leaves the source's terminal to the source", async () => {
		class ForkingHarness extends FakeHarness {
			canFork() {
				return true;
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new ForkingHarness({
							...SCRIPT,
							start: [
								{
									kind: "session",
									session: { status: "idle", harnessSessionId: "agent-source" },
								},
							],
						}),
				],
			]),
		});
		const source = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
			terminalId: "terminal-source",
		});

		const forked = await runtime.commands.forkSession({
			commandId: randomUUID(),
			sessionId: source.sessionId,
			cwd: "/tmp/workspace",
		});

		const branch = runtime.commands
			.listSessions({})
			.find((session) => session.sessionId === forked?.sessionId);
		expect(branch).toMatchObject({ terminalId: null, launchTerminalId: null });
		await runtime.dispose();
	});

	test("forkSession starts the branch in the source's mode", async () => {
		const startModes: (string | undefined)[] = [];
		class ForkingHarness extends FakeHarness {
			override start(options: Parameters<FakeHarness["start"]>[0]) {
				startModes.push(options.modeId);
				return super.start(options);
			}
			canFork() {
				return true;
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new ForkingHarness({
							...SCRIPT,
							start: [
								{
									kind: "session",
									session: {
										status: "idle",
										modeId: "bypassPermissions",
										harnessSessionId: "agent-source",
									},
								},
							],
						}),
				],
			]),
		});
		const source = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});

		await runtime.commands.forkSession({
			commandId: randomUUID(),
			sessionId: source.sessionId,
			cwd: "/tmp/workspace",
		});

		expect(startModes).toEqual([undefined, "bypassPermissions"]);
		await runtime.dispose();
	});

	test.each([
		{
			name: "opens in the mode the agent took",
			offered: "plan",
			taken: "plan",
			opens: true,
		},
		{
			name: "is removed when the agent takes no mode",
			offered: "plan",
			taken: undefined,
			opens: false,
		},
	])("a side chat fork $name", async ({ offered, taken, opens }) => {
		const startModes: (string | undefined)[] = [];
		const runtime = forkingRuntime({
			availableModes: ["bypassPermissions", offered],
			onStart: (modeId) => startModes.push(modeId),
			taken,
		});
		const source = createSession(runtime);
		const forked = await runtime.commands
			.forkSession({
				commandId: randomUUID(),
				sessionId: source.sessionId,
				cwd: "/tmp/workspace",
				sideChat: { title: "Fix the build" },
			})
			.catch((error: Error) => error.message);

		expect(startModes).toEqual([undefined, offered]);
		if (opens) expect(forked).toMatchObject({ modeId: offered });
		else expect(forked).toBe("Could not branch this conversation");
		expect(runtime.commands.listSessions({})).toHaveLength(opens ? 2 : 1);
		await runtime.dispose();
	});

	test("a side chat starts ask-only, and resumed from history keeps the mode the user chose", async () => {
		const startModes: (string | undefined)[] = [];
		const runtime = forkingRuntime({
			availableModes: ["bypassPermissions", "plan"],
			onStart: (modeId) => startModes.push(modeId),
			taken: "plan",
		});
		const { commands } = runtime;
		const source = createSession(runtime);
		const forked = await commands.forkSession({
			commandId: randomUUID(),
			sessionId: source.sessionId,
			cwd: "/tmp/workspace",
			sideChat: { title: "Fix the build" },
		});
		const sessionId = forked?.sessionId ?? "";
		expect(startModes.at(-1)).toBe("plan");
		const sideChatOf = (id: string) =>
			commands.getSession({ sessionId: id }).session?.sideChat;
		expect(sideChatOf(sessionId)).toEqual({
			modeId: "plan",
			title: "Fix the build",
			copiedPrompts: 2,
		});

		expect(runtime.live.require(sessionId).state.modeId).toBe("plan");
		commands.setMode({
			commandId: randomUUID(),
			sessionId,
			modeId: "bypassPermissions",
		});
		await waitFor(
			() => runtime.live.get(sessionId)?.state.modeId === "bypassPermissions",
		);
		await commands.closeSession({ sessionId, userClosed: true });
		const reopened = commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
			resume: { harnessSessionId: "agent-copy", replacesSessionId: sessionId },
		});

		expect(startModes.at(-1)).toBe("bypassPermissions");
		expect(sideChatOf(reopened.sessionId)).toMatchObject({
			title: "Fix the build",
			copiedPrompts: 2,
		});
		await runtime.dispose();
	});

	test("editing a copied prompt leaves only the prompts before it as copied", async () => {
		const runtime = forkingRuntime({
			availableModes: ["bypassPermissions", "plan"],
			taken: "plan",
		});
		const { commands } = runtime;
		const source = createSession(runtime);
		const forked = await commands.forkSession({
			commandId: randomUUID(),
			sessionId: source.sessionId,
			cwd: "/tmp/workspace",
			sideChat: {},
		});
		const edited = await commands
			.rewindSession({
				commandId: randomUUID(),
				sessionId: forked?.sessionId ?? "",
				itemId: "two",
				cwd: "/tmp/workspace",
				prompt: "two, edited",
			})
			.catch(() => null);
		expect(
			commands.getSession({ sessionId: edited?.sessionId ?? "" }).session
				?.sideChat?.copiedPrompts,
		).toBe(1);
		await runtime.dispose();
	});

	test("a side chat fork is declined when the agent has no ask-only mode", async () => {
		const runtime = forkingRuntime({ availableModes: ["bypassPermissions"] });
		const source = createSession(runtime);
		expect(
			await runtime.commands.forkSession({
				commandId: randomUUID(),
				sessionId: source.sessionId,
				cwd: "/tmp/workspace",
				sideChat: { title: "Fix the build" },
			}),
		).toBeNull();
		expect(runtime.commands.listSessions({})).toHaveLength(1);
		await runtime.dispose();
	});

	test("forkSession settles a tool call the source was still running", async () => {
		class ForkingHarness extends FakeHarness {
			canFork() {
				return true;
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new ForkingHarness({
							...SCRIPT,
							start: [
								{
									kind: "item",
									turnId: "history",
									item: {
										id: "copied-tool",
										kind: "tool_call",
										title: "sleep 30",
										status: "running",
										startedAtMs: 1,
									},
								},
								{
									kind: "session",
									session: { status: "idle", harnessSessionId: "agent-source" },
								},
							],
						}),
				],
			]),
		});
		const source = createSession(runtime);
		const forked = await runtime.commands.forkSession({
			commandId: randomUUID(),
			sessionId: source.sessionId,
			cwd: "/tmp/workspace",
		});

		const page = runtime.commands.getItems({
			sessionId: forked?.sessionId ?? "",
		});
		const statuses = page.ok
			? page.envelopes.flatMap(({ event }) =>
					event.type === "item" && event.item.id === "copied-tool"
						? [(event.item as { status?: string }).status]
						: [],
				)
			: [];
		expect(statuses.at(-1)).toBe("canceled");
		await runtime.dispose();
	});

	test("forkSession has the branch's own agent copy the source's session", async () => {
		const starts: Parameters<FakeHarness["start"]>[0][] = [];
		class ForkingHarness extends FakeHarness {
			override start(options: Parameters<FakeHarness["start"]>[0]) {
				starts.push(options);
				return super.start(options);
			}
			canFork() {
				return true;
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new ForkingHarness({
							...SCRIPT,
							start: [
								{
									kind: "session",
									session: { status: "idle", harnessSessionId: "agent-source" },
								},
							],
						}),
				],
			]),
		});
		const source = createSession(runtime);

		const forked = await runtime.commands.forkSession({
			commandId: randomUUID(),
			sessionId: source.sessionId,
			cwd: "/tmp/workspace",
		});

		expect(forked?.sessionId).not.toBe(source.sessionId);
		expect(starts.at(-1)?.fork).toEqual({ harnessSessionId: "agent-source" });
		expect(starts.at(-1)?.resume).toBeUndefined();
		await runtime.dispose();
	});

	test("forkSession removes a branch whose agent cannot open the copy, and says so", async () => {
		const { runtime, source } = failingForkRuntime();

		await expect(
			runtime.commands.forkSession({
				commandId: randomUUID(),
				sessionId: source.sessionId,
				cwd: "/tmp/workspace",
			}),
		).rejects.toThrow("Could not branch this conversation");
		expect(
			runtime.commands.listSessions({}).map((session) => session.sessionId),
		).toEqual([source.sessionId]);
		await runtime.dispose();
	});

	test("forkSession never removes a chat it did not create, even with a reused command id", async () => {
		const { runtime, source } = failingForkRuntime();
		const commandId = randomUUID();
		const other = runtime.commands.createSession({
			commandId,
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});
		await runtime.commands.closeSession({ sessionId: other.sessionId });

		await expect(
			runtime.commands.forkSession({
				commandId,
				sessionId: source.sessionId,
				cwd: "/tmp/workspace",
			}),
		).rejects.toThrow("Could not branch this conversation");
		expect(
			runtime.commands.listSessions({}).map((session) => session.sessionId),
		).toContain(other.sessionId);
		await runtime.dispose();
	});

	test("forkSession declines a branch into another agent", async () => {
		const { runtime, source } = failingForkRuntime();
		await expect(
			runtime.commands.forkSession({
				commandId: randomUUID(),
				sessionId: source.sessionId,
				cwd: "/tmp/workspace",
				harness: "another-agent",
			}),
		).resolves.toBeNull();
		expect(
			runtime.commands.listSessions({}).map((session) => session.sessionId),
		).toEqual([source.sessionId]);
		await runtime.dispose();
	});

	test("forkSession waits for a session that is still starting", async () => {
		let sourceId = "";
		const statusesAtFork: (string | undefined)[] = [];
		const runtime: ChatRuntime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new (class extends FakeHarness {
							canFork() {
								statusesAtFork.push(runtime.sessions.get(sourceId)?.status);
								return true;
							}
						})({
							...SCRIPT,
							start: [
								{ kind: "session", session: { modeId: "default" } },
								{
									kind: "session",
									session: { status: "idle", harnessSessionId: "agent-source" },
									delayMs: 20,
								},
							],
						}),
				],
			]),
		});
		sourceId = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
			resume: { harnessSessionId: "agent-cli" },
		}).sessionId;

		const forked = await runtime.commands.forkSession({
			commandId: randomUUID(),
			sessionId: sourceId,
			cwd: "/tmp/workspace",
		});

		expect(forked).not.toBeNull();
		expect(statusesAtFork).toEqual(["idle"]);
		await runtime.dispose();
	});

	test("forkSession gives up when the agent dies while starting", async () => {
		let forkCalls = 0;
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new (class extends FakeHarness {
							canFork() {
								forkCalls += 1;
								return true;
							}
						})({
							...SCRIPT,
							start: [
								{ kind: "session", session: { status: "dead" }, delayMs: 10 },
							],
						}),
				],
			]),
		});
		const source = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});

		const forked = await runtime.commands.forkSession({
			commandId: randomUUID(),
			sessionId: source.sessionId,
			cwd: "/tmp/workspace",
		});

		expect(forked).toBeNull();
		expect(forkCalls).toBe(0);
		await runtime.dispose();
	});

	test("forkSession gives up when the agent's start ends without a status", async () => {
		let forkCalls = 0;
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new (class extends FakeHarness {
							start() {
								return (async function* () {})();
							}
							canFork() {
								forkCalls += 1;
								return true;
							}
						})(SCRIPT),
				],
			]),
		});
		const source = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: "workspace-1",
			harness: FAKE_HARNESS,
			cwd: "/tmp/workspace",
		});

		const forked = await runtime.commands.forkSession({
			commandId: randomUUID(),
			sessionId: source.sessionId,
			cwd: "/tmp/workspace",
		});

		expect(forked).toBeNull();
		expect(forkCalls).toBe(0);
		await runtime.dispose();
	});

	test("rewindSession hands over a message sent into a running turn instead of forking", async () => {
		const cuts: (string | undefined)[] = [];
		class CuttingHarness extends FakeHarness {
			canFork(cut?: { upToMessageId: string }) {
				cuts.push(cut?.upToMessageId);
				return true;
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new CuttingHarness({
							turns: [
								[
									{ kind: "turn", turn: turn("t9") },
									{
										kind: "turn",
										turn: turn("t9", { status: "completed" }),
									},
									{ kind: "session", session: { status: "idle" } },
								],
							],
						}),
				],
			]),
		});
		const { sessionId } = createSession(runtime);
		const done = turn("t1", { status: "completed", completedAtMs: 2 });
		runtime.live.require(sessionId).seed([
			{ type: "turn", turn: turn("t1") },
			{ type: "item", item: userMessage("u1", "first"), turnId: "t1" },
			{
				type: "item",
				item: { ...agentMessage("a1", "working"), agentMessageId: "msg_1" },
				turnId: "t1",
			},
			{ type: "item", item: userMessage("u2", "steer"), turnId: "t1" },
			{ type: "turn", turn: done },
		]);

		await runtime.commands.rewindSession({
			commandId: randomUUID(),
			sessionId,
			itemId: "u2",
			prompt: "second, edited",
			handoffPrompt: "earlier conversation",
			cwd: "/tmp/workspace",
		});

		expect(cuts).toEqual([]);
		await runtime.dispose();
	});

	test("rewindSession forks at the main agent's message, not a subagent's", async () => {
		const cuts: (string | undefined)[] = [];
		class CuttingHarness extends FakeHarness {
			canFork(cut?: { upToMessageId: string }) {
				cuts.push(cut?.upToMessageId);
				return true;
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new CuttingHarness({
							start: [
								{
									kind: "session",
									session: { status: "idle", harnessSessionId: "agent-source" },
								},
							],
							turns: [
								[
									{ kind: "turn", turn: turn("t9") },
									{
										kind: "turn",
										turn: turn("t9", { status: "completed" }),
									},
									{ kind: "session", session: { status: "idle" } },
								],
							],
						}),
				],
			]),
		});
		const { sessionId } = createSession(runtime);
		runtime.live.require(sessionId).seed([
			{ type: "turn", turn: turn("t1") },
			{ type: "item", item: userMessage("u1", "first"), turnId: "t1" },
			{
				type: "item",
				item: { ...agentMessage("a1", "working"), agentMessageId: "msg_1" },
				turnId: "t1",
			},
			{
				type: "item",
				item: {
					...agentMessage("sub:child:a1", "child reply"),
					parentItemId: "subagent:child",
					agentMessageId: "child_msg_1",
				},
				turnId: "t1",
			},
			{
				type: "turn",
				turn: turn("t1", { status: "completed", completedAtMs: 2 }),
			},
			{ type: "turn", turn: turn("t2", { startedAtMs: 3 }) },
			{ type: "item", item: userMessage("u2", "second"), turnId: "t2" },
			{
				type: "turn",
				turn: turn("t2", {
					status: "completed",
					startedAtMs: 3,
					completedAtMs: 4,
				}),
			},
		]);

		await runtime.commands.rewindSession({
			commandId: randomUUID(),
			sessionId,
			itemId: "u2",
			prompt: "second, edited",
			handoffPrompt: "earlier conversation",
			cwd: "/tmp/workspace",
		});

		expect(cuts).toEqual(["msg_1"]);
		await runtime.dispose();
	});

	test("rewindSession opens no other chat when its attempt is stopped while it starts", async () => {
		const sent: unknown[] = [];
		class StallingForkHarness extends FakeHarness {
			private stalled: FakeHarness | null = null;
			override start(options: Parameters<FakeHarness["start"]>[0]) {
				if (!options.fork) return super.start(options);
				this.stalled = new FakeHarness({ ...SCRIPT, start: [] });
				return this.stalled.start(options);
			}
			override prompt(content: Parameters<FakeHarness["prompt"]>[0]) {
				sent.push(content);
				return super.prompt(content);
			}
			override async dispose() {
				await this.stalled?.dispose();
				await super.dispose();
			}
			canFork() {
				return true;
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new StallingForkHarness({
							...SCRIPT,
							start: [
								{
									kind: "session",
									session: { status: "idle", harnessSessionId: "agent-source" },
								},
							],
						}),
				],
			]),
		});
		const { sessionId } = createSession(runtime);
		runtime.live.require(sessionId).seed(rewindTranscript());

		const rewound = runtime.commands.rewindSession({
			commandId: randomUUID(),
			sessionId,
			itemId: "u2",
			prompt: "second, edited",
			handoffPrompt: "earlier conversation",
			cwd: "/tmp/workspace",
		});
		await waitFor(() => runtime.commands.listSessions({}).length === 2);
		const attempt = runtime.commands
			.listSessions({})
			.find((session) => session.sessionId !== sessionId);
		await runtime.commands.closeSession({
			sessionId: attempt?.sessionId ?? "",
		});

		await expect(rewound).rejects.toThrow();
		expect(runtime.commands.listSessions({})).toHaveLength(2);
		expect(sent).toEqual([]);
		await runtime.dispose();
	});

	test("rewindSession hands the conversation over when the fork does not start", async () => {
		const forks: unknown[] = [];
		const sent: unknown[] = [];
		class FailingForkHarness extends FakeHarness {
			override start(options: Parameters<FakeHarness["start"]>[0]) {
				forks.push(options.fork);
				if (!options.fork) return super.start(options);
				return (async function* () {
					yield {
						kind: "session" as const,
						session: { status: "dead" as const },
					};
				})();
			}
			override prompt(content: Parameters<FakeHarness["prompt"]>[0]) {
				sent.push(content);
				return super.prompt(content);
			}
			canFork() {
				return true;
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() =>
						new FailingForkHarness({
							start: [
								{
									kind: "session",
									session: { status: "idle", harnessSessionId: "agent-source" },
								},
							],
							turns: [
								[
									{ kind: "turn", turn: turn("t9") },
									{
										kind: "turn",
										turn: turn("t9", { status: "completed" }),
									},
									{ kind: "session", session: { status: "idle" } },
								],
							],
						}),
				],
			]),
		});
		const { sessionId } = createSession(runtime);
		runtime.live.require(sessionId).seed(rewindTranscript());

		const rewound = await runtime.commands.rewindSession({
			commandId: randomUUID(),
			sessionId,
			itemId: "u2",
			prompt: "second, edited",
			handoffPrompt: "earlier conversation",
			cwd: "/tmp/workspace",
		});

		expect(forks.at(-2)).toMatchObject({ harnessSessionId: "agent-source" });
		expect(forks.at(-1)).toBeUndefined();
		expect(runtime.live.get(rewound.sessionId)).toBeDefined();
		await waitFor(() => sent.length === 1);
		expect(sent[0]).toEqual([
			{
				type: "text",
				text: "<superset-context>earlier conversation</superset-context>",
			},
			{ type: "text", text: "second, edited" },
		]);
		await runtime.dispose();
	});

	test("rewindSession closes the session it opened when setting it up fails", async () => {
		const reply = [
			{ kind: "turn" as const, turn: turn("t1") },
			{
				kind: "item" as const,
				item: agentMessage("t1-reply", "hi"),
				turnId: "t1",
			},
			{
				kind: "turn" as const,
				turn: turn("t1", { status: "completed" }),
			},
			{ kind: "session" as const, session: { status: "idle" as const } },
		];
		let created = 0;
		class UnreachableHarness extends FakeHarness {
			override prompt(content: Parameters<FakeHarness["prompt"]>[0]) {
				if (created > 1) throw new Error("agent unreachable");
				return super.prompt(content);
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() => {
						created += 1;
						return new UnreachableHarness({ turns: [reply] });
					},
				],
			]),
		});
		const { sessionId } = createSession(runtime);
		const sent = runtime.commands.prompt({
			commandId: randomUUID(),
			sessionId,
			clientId: "client-1",
			content: [{ type: "text", text: "hello" }],
		});
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");

		await expect(
			runtime.commands.rewindSession({
				commandId: randomUUID(),
				sessionId,
				itemId: sent.itemId,
				prompt: "second, edited",
				handoffPrompt: "earlier conversation",
				cwd: "/tmp/workspace",
			}),
		).rejects.toThrow("agent unreachable");
		const opened = runtime.commands
			.listSessions({})
			.filter((session) => session.sessionId !== sessionId);
		expect(opened).toHaveLength(1);
		expect(runtime.live.get(opened[0]?.sessionId ?? "")).toBeNull();
		await runtime.dispose();
	});

	test("getSession says why a dead session died", async () => {
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					FAKE_HARNESS,
					() => {
						const adapter = new FakeHarness({ turns: [] });
						adapter.start = async function* () {
							yield* [];
							throw new Error("Authentication required");
						};
						return adapter;
					},
				],
			]),
		});
		const { sessionId } = createSession(runtime);
		await waitFor(() => runtime.sessions.get(sessionId)?.status === "dead");
		expect(runtime.commands.getSession({ sessionId }).lastError).toBe(
			"Authentication required",
		);
		await runtime.dispose();
	});
});

describe("setting a session option", () => {
	test("with confirm, fails when the agent refuses the setting", async () => {
		class RefusingHarness extends FakeHarness {
			setConfigOption(_configId: string, value: string): Promise<boolean> {
				return Promise.resolve(value !== "refused");
			}
		}
		const runtime = createTestRuntime({
			harnesses: new Map([[FAKE_HARNESS, () => new RefusingHarness(SCRIPT)]]),
		});
		const { sessionId } = createSession(runtime);
		const set = (value: string, confirm?: boolean) =>
			runtime.commands.setConfigOption({
				commandId: randomUUID(),
				sessionId,
				configId: "model",
				value,
				...(confirm ? { confirm } : {}),
			});

		expect(set("refused")).toBeUndefined();
		await expect(set("taken", true)).resolves.toBeUndefined();
		await expect(set("refused", true)).rejects.toThrow(
			"the agent did not take that setting",
		);

		await runtime.dispose();
	});
});
