import { describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { CONTINUE_PROMPT } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { FakeHarness, type FakeHarnessScript } from "../../harness/fake";
import type { ChatRuntime } from "../../index";
import type { HarnessFactoryOptions, HarnessRegistry } from "../../sessions";
import { agentMessage, turn } from "../../testing/fixtures";
import { createTestRuntime } from "../../testing/testRuntime";
import { FAKE_HARNESS, waitFor } from "../../testing/testUtils";

type Turns = FakeHarnessScript["turns"];

const text = (value: string): UserContent[] => [{ type: "text", text: value }];

const NEVER_ENDS: Turns[number] = [{ kind: "turn", turn: turn("t1") }];

const REFUSED: Turns[number] = [
	{ kind: "turn", turn: turn("t1") },
	{ kind: "session", session: { usageLimit: { hitAtMs: 2, resetsAtMs: 50 } } },
	{
		kind: "turn",
		turn: turn("t1", {
			status: "failed",
			error: { message: "error_during_execution" },
			completedAtMs: 2,
		}),
	},
	{ kind: "session", session: { status: "idle" } },
];

const COMPLETED: Turns[number] = [
	{ kind: "turn", turn: turn("t2") },
	{ kind: "item", item: agentMessage("a2", "done"), turnId: "t2" },
	{ kind: "turn", turn: turn("t2", { status: "completed", completedAtMs: 4 }) },
	{ kind: "session", session: { status: "idle" } },
];

const DIES_AT_START: Turns = [];

function startChat(...turnsOfLaunch: Turns[]) {
	const launches: { options: HarnessFactoryOptions; agent: FakeHarness }[] = [];
	const harnesses: HarnessRegistry = new Map([
		[
			FAKE_HARNESS,
			(options) => {
				const turns = turnsOfLaunch[launches.length] ?? [];
				const agent = new FakeHarness({
					start: [
						{
							kind: "session",
							session:
								turns === DIES_AT_START
									? { status: "dead" }
									: { status: "idle", harnessSessionId: "agent-1" },
						},
					],
					turns,
				});
				launches.push({ options, agent });
				return agent;
			},
		],
	]);
	const changed: string[] = [];
	const runtime = createTestRuntime({
		harnesses,
		onSessionChanged: (change) => {
			changed.push(change.sessionId);
		},
	});
	const { sessionId } = runtime.commands.createSession({
		commandId: randomUUID(),
		scopeId: "workspace-1",
		harness: FAKE_HARNESS,
		cwd: "/tmp/workspace",
		terminalId: "terminal-1",
	});
	return { runtime, sessionId, launches, changed };
}

const state = (runtime: ChatRuntime, sessionId: string) =>
	runtime.live.get(sessionId)?.state;

const idle = (runtime: ChatRuntime, sessionId: string) =>
	waitFor(() => state(runtime, sessionId)?.status === "idle");

const limited = (runtime: ChatRuntime, sessionId: string) =>
	waitFor(
		() =>
			state(runtime, sessionId)?.usageLimit !== undefined &&
			state(runtime, sessionId)?.status === "idle",
	);

describe("relaunching a chat's agent", () => {
	test("an idle chat gets a new agent under the same chat and is not prompted", async () => {
		const { runtime, sessionId, launches } = startChat();
		await idle(runtime, sessionId);

		expect(await runtime.commands.relaunchSession(sessionId)).toBe(true);
		await idle(runtime, sessionId);

		expect(launches).toHaveLength(2);
		expect(launches[1]?.options).toMatchObject({
			sessionId,
			terminalId: "terminal-1",
			resume: { harnessSessionId: "agent-1" },
		});
		expect(launches[1]?.agent.prompted).toEqual([]);
		await runtime.dispose();
	});

	test("work that a usage limit stopped continues on the new agent", async () => {
		const { runtime, sessionId, launches } = startChat([REFUSED], [COMPLETED]);
		await idle(runtime, sessionId);
		runtime.live.require(sessionId).prompt(text("first"), randomUUID());
		await limited(runtime, sessionId);

		expect(await runtime.commands.relaunchSession(sessionId)).toBe(true);
		await waitFor(() => launches[1]?.agent.prompted.length === 1);

		expect(launches[1]?.agent.prompted).toEqual([text(CONTINUE_PROMPT)]);
		expect(state(runtime, sessionId)?.usageLimit).toBeUndefined();
		await runtime.dispose();
	});

	test("a prompt queued behind the refused turn runs on the new agent", async () => {
		const { runtime, sessionId, launches } = startChat([REFUSED], [COMPLETED]);
		await idle(runtime, sessionId);
		const live = runtime.live.require(sessionId);
		live.prompt(text("first"), randomUUID());
		live.prompt(text("second"), randomUUID());
		await limited(runtime, sessionId);

		expect(await runtime.commands.relaunchSession(sessionId)).toBe(true);
		await waitFor(() => launches[1]?.agent.prompted.length === 1);

		expect(launches[1]?.agent.prompted).toEqual([text("second")]);
		await runtime.dispose();
	});

	test.each([
		true,
		false,
	])("a concurrent continuation adopts work after shutdown, queued=%s", async (queued) => {
		const { runtime, sessionId, launches } = startChat([REFUSED], [COMPLETED]);
		await idle(runtime, sessionId);
		const live = runtime.live.require(sessionId);
		live.prompt(text("first"), randomUUID());
		if (queued) live.prompt(text("second"), randomUUID());
		await limited(runtime, sessionId);
		const relaunch = runtime.commands.relaunchSession(sessionId);
		runtime.commands.continueSession({
			sessionId,
			cwd: "/tmp/workspace",
			harnessSessionId: "agent-1",
		});
		expect(await relaunch).toBe(true);
		await idle(runtime, sessionId);
		expect(launches).toHaveLength(2);
		expect(launches[1]?.agent.prompted).toEqual([
			text(queued ? "second" : CONTINUE_PROMPT),
		]);
		await runtime.dispose();
	});

	test("a new prompt cannot overtake paused work during a concurrent reopen", async () => {
		const { runtime, sessionId, launches } = startChat(
			[REFUSED],
			[COMPLETED, COMPLETED],
		);
		await idle(runtime, sessionId);
		const live = runtime.live.require(sessionId);
		live.prompt(text("first"), randomUUID());
		live.prompt(text("second"), randomUUID());
		await limited(runtime, sessionId);
		const relaunch = runtime.commands.relaunchSession(sessionId);
		runtime.commands.continueSession({
			sessionId,
			cwd: "/tmp/workspace",
			harnessSessionId: "agent-1",
		});
		const third = runtime.live
			.require(sessionId)
			.prompt(text("third"), randomUUID());
		expect(launches[1]?.agent.prompted).toEqual([]);
		expect(third.queued).toBe(true);
		await relaunch;
		await waitFor(() => launches[1]?.agent.prompted.length === 2);
		expect(launches[1]?.agent.prompted).toEqual([
			text("second"),
			text("third"),
		]);
		await runtime.dispose();
	});

	test("Send now waits for the old agent to finish shutdown", async () => {
		const { runtime, sessionId, launches } = startChat(
			[REFUSED],
			[COMPLETED, COMPLETED],
		);
		await idle(runtime, sessionId);
		const live = runtime.live.require(sessionId);
		live.prompt(text("first"), randomUUID());
		live.prompt(text("second"), randomUUID());
		await limited(runtime, sessionId);
		const relaunch = runtime.commands.relaunchSession(sessionId);
		runtime.commands.continueSession({
			sessionId,
			cwd: "/tmp/workspace",
			harnessSessionId: "agent-1",
		});
		const successor = runtime.live.require(sessionId);
		const third = successor.prompt(text("third"), randomUUID());
		successor.steerQueued(third.itemId);
		expect(launches[1]?.agent.prompted).toEqual([]);
		await relaunch;
		await waitFor(() => launches[1]?.agent.prompted.length === 2);
		expect(launches[1]?.agent.prompted).toEqual([
			text("third"),
			text("second"),
		]);
		await runtime.dispose();
	});

	test("a synchronous delivery failure after shutdown ends the replacement", async () => {
		const { runtime, sessionId, launches } = startChat(
			[REFUSED],
			[COMPLETED],
			[COMPLETED],
		);
		await idle(runtime, sessionId);
		const live = runtime.live.require(sessionId);
		live.prompt(text("first"), randomUUID());
		live.prompt(text("second"), randomUUID());
		await limited(runtime, sessionId);
		const prior = launches[0]?.agent;
		if (!prior) throw new Error("No first agent");
		const dispose = prior.dispose.bind(prior);
		const { promise, resolve } = Promise.withResolvers<void>();
		prior.dispose = async () => {
			await promise;
			await dispose();
		};
		const relaunch = runtime.commands.relaunchSession(sessionId);
		runtime.commands.continueSession({
			sessionId,
			cwd: "/tmp/workspace",
			harnessSessionId: "agent-1",
		});
		const next = launches[1]?.agent;
		if (!next) throw new Error("No replacement");
		next.prompt = () => {
			throw new Error("prompt rejected");
		};
		await runtime.live.require(sessionId).whenStarted();
		resolve();
		await relaunch;
		await waitFor(() => state(runtime, sessionId)?.status === "dead");
		runtime.commands.continueSession({
			sessionId,
			cwd: "/tmp/workspace",
			harnessSessionId: "agent-1",
		});
		await waitFor(() => launches[2]?.agent.prompted.length === 1);
		expect(launches[2]?.agent.prompted).toEqual([text("second")]);
		await runtime.dispose();
	});

	test.each([
		undefined,
		"router:studio",
	])("a queued prompt retains its launch choice after startup fails, account=%s", async (accountKey) => {
		const { runtime, sessionId, launches } = startChat(
			[REFUSED],
			DIES_AT_START,
			[COMPLETED],
		);
		await idle(runtime, sessionId);
		const live = runtime.live.require(sessionId);
		live.prompt(text("first"), randomUUID());
		live.prompt(text("second"), randomUUID());
		await limited(runtime, sessionId);

		expect(await runtime.commands.relaunchSession(sessionId, accountKey)).toBe(
			true,
		);
		expect(await runtime.live.require(sessionId).whenStarted()).toBe(false);
		await waitFor(() => state(runtime, sessionId)?.status === "dead");
		runtime.commands.continueSession({
			sessionId,
			cwd: "/tmp/workspace",
			harnessSessionId: "agent-1",
		});
		await waitFor(() => launches[2]?.agent.prompted.length === 1);

		expect(launches[2]?.agent.prompted).toEqual([text("second")]);
		expect(launches[1]?.options.relaunchAccountKey).toBe(accountKey);
		expect(launches[2]?.options.relaunchAccountKey).toBe(accountKey);
		await runtime.dispose();
	});

	test("a chat with a turn in progress keeps its agent", async () => {
		const { runtime, sessionId, launches } = startChat([NEVER_ENDS]);
		await idle(runtime, sessionId);
		const live = runtime.live.require(sessionId);
		live.prompt(text("first"), randomUUID());
		await waitFor(() => live.turn?.status === "running");

		expect(runtime.commands.canRelaunchSession(sessionId)).toBe(false);
		expect(await runtime.commands.relaunchSession(sessionId)).toBe(false);

		expect(launches).toHaveLength(1);
		expect(runtime.live.get(sessionId)).toBe(live);
		await runtime.dispose();
	});

	test("a chat closed while its agent shuts down stays closed", async () => {
		const { runtime, sessionId, launches, changed } = startChat();
		await idle(runtime, sessionId);
		changed.length = 0;

		const relaunched = runtime.commands.relaunchSession(sessionId);
		await runtime.commands.closeSession({ sessionId });

		expect(await relaunched).toBe(false);
		expect(launches).toHaveLength(1);
		expect(runtime.live.get(sessionId)).toBeNull();
		expect(changed).toEqual([sessionId]);
		await runtime.dispose();
	});

	test("work that the person stopped does not continue on the new agent", async () => {
		const { runtime, sessionId, launches } = startChat([NEVER_ENDS]);
		await idle(runtime, sessionId);
		const live = runtime.live.require(sessionId);
		live.prompt(text("first"), randomUUID());
		await waitFor(() => live.turn?.status === "running");
		live.cancelTurn("t1");
		await waitFor(() => live.turn?.status === "interrupted" && !live.busy);

		expect(await runtime.commands.relaunchSession(sessionId)).toBe(true);
		await idle(runtime, sessionId);

		expect(launches[1]?.agent.prompted).toEqual([]);
		await runtime.dispose();
	});
});
