import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { ChatSelections } from "@superset/chat/core";
import { isDurableEnvelope } from "@superset/chat/protocol";
import { FakeHarness, type FakeHarnessScript } from "../../harness/fake";
import type { ChatRuntimeOptions } from "../../index";
import { markSessionOpen } from "../../projection";
import {
	createChatCallerFactory,
	createChatRouter,
} from "../../router/router/router";
import type { HarnessFactoryOptions } from "../../sessions";
import { turn } from "../../testing/fixtures";
import { createTestRuntime } from "../../testing/testRuntime";
import { FAKE_HARNESS, waitFor } from "../../testing/testUtils";

const content = [
	{ type: "text" as const, text: "hello" },
	{
		type: "attachment" as const,
		attachmentId: "a",
		name: "test",
		mimeType: "text/plain",
	},
];
async function failedChat({
	terminalId,
	selections,
	saved = false,
	crashed = false,
	failStart = false,
	wrongId = false,
	onAppend,
}: {
	terminalId?: string;
	selections?: ChatSelections;
	saved?: boolean;
	crashed?: boolean;
	failStart?: boolean;
	wrongId?: boolean;
	onAppend?: ChatRuntimeOptions["onAppend"];
} = {}) {
	const agents: FakeHarness[] = [];
	const launches: HarnessFactoryOptions[] = [];
	const failure: FakeHarnessScript["turns"][number] = [
		{ kind: "turn", turn: turn("failed") },
		{
			kind: "turn",
			turn: turn("failed", {
				status: "failed",
				error: { kind: crashed ? "crashed" : "auth", message: "failed" },
			}),
		},
		{ kind: "session", session: { status: crashed ? "dead" : "idle" } },
	];
	const runtime = createTestRuntime({
		onAppend,
		harnesses: new Map([
			[
				FAKE_HARNESS,
				(options) => {
					launches.push(options);
					const first = !agents.length;
					const agent = new FakeHarness({
						start: [
							{
								kind: "session",
								session: {
									status: !first && failStart ? "dead" : "idle",
									harnessSessionId: saved
										? first || !wrongId
											? "native"
											: "different"
										: undefined,
								},
							},
						],
						turns: first
							? [failure, [{ kind: "turn", turn: turn("other") }]]
							: [[{ kind: "turn", turn: turn("retry") }]],
					});
					agents.push(agent);
					return agent;
				},
			],
		]),
	});
	const caller = createChatCallerFactory(
		createChatRouter(runtime, { resolveCwd: () => "/tmp/workspace" }),
	)({});
	const workspaceId = "workspace";
	const { sessionId } = await caller.createSession({
		workspaceId,
		terminalId,
		commandId: randomUUID(),
		harness: FAKE_HARNESS,
		...selections,
	});
	const source = runtime.live.require(sessionId);
	await source.whenStarted();
	source.prompt(content, "first");
	await waitFor(
		() =>
			source.turn?.status === "failed" &&
			source.state.status === (crashed ? "dead" : "idle"),
	);
	const input = {
		workspaceId,
		sessionId,
		content,
		cursor: runtime.journal.cursor(sessionId),
		commandId: randomUUID(),
	};
	return { caller, runtime, source, input, agents, launches };
}

test("signing in before a native session opens keeps the requested model, effort and mode", async () => {
	const selections = {
		modelId: "grok-5-beta",
		effortId: "high",
		modeId: "ask",
	};
	const { caller, runtime, input, launches } = await failedChat({ selections });
	try {
		expect(await caller.recoverTurn(input)).toBeTruthy();
		expect(launches[1]).toMatchObject(selections);
	} finally {
		await runtime.dispose();
	}
});

test("one recovery delivers text and attachments before retiring the source", async () => {
	const { caller, runtime, input, agents } = await failedChat();
	try {
		const next = await caller.recoverTurn(input);
		expect(next).toBeTruthy();
		expect(await caller.recoverTurn(input)).toBe(next);
		expect(agents[1]?.prompted).toEqual([content]);
		expect(runtime.live.get(input.sessionId)).toBeNull();
		expect(
			runtime.commands
				.listSessions({ scopeId: input.workspaceId })
				.find((row) => row.sessionId === next)?.launchTerminalId,
		).toBe(input.sessionId);
	} finally {
		await runtime.dispose();
	}
});
test.each([
	false,
	true,
])("work arriving on another client during startup keeps its agent (saved: %s)", async (saved) => {
	const { runtime, source, input, agents } = await failedChat({ saved });
	try {
		const recovery = runtime.commands.recoverTurn({
			...input,
			cwd: "/tmp/workspace",
		});
		const staged = runtime.sessions
			.listByScope(input.workspaceId)
			.find((row) => row.sessionId !== input.sessionId);
		expect(staged?.closedAt).toBeTruthy();
		expect(staged?.launchTerminalId).toBeNull();
		const listedIds = () =>
			runtime.commands
				.listSessions({ scopeId: input.workspaceId })
				.map((row) => row.sessionId);
		expect(listedIds()).toEqual([input.sessionId]);
		source.prompt([{ type: "text", text: "new" }], "second");
		expect(await recovery).toBeNull();
		expect(runtime.live.get(input.sessionId)).toBe(source);
		expect(
			runtime.commands
				.listSessions({ scopeId: input.workspaceId })
				.filter((row) => row.live),
		).toHaveLength(1);
		expect(agents[1]?.prompted).toEqual([]);
		expect(listedIds()).toEqual([input.sessionId]);
		expect(runtime.sessions.listByScope(input.workspaceId)).toHaveLength(1);
	} finally {
		await runtime.dispose();
	}
});
test("a failed fresh start cleans up the replacement only", async () => {
	const { caller, runtime, source, input } = await failedChat({
		failStart: true,
	});
	try {
		expect(await caller.recoverTurn(input)).toBeNull();
		expect(
			runtime.commands
				.listSessions({ scopeId: input.workspaceId })
				.map((row) => row.sessionId),
		).toEqual([input.sessionId]);
		expect(runtime.live.get(input.sessionId)).toBe(source);
		expect(
			runtime.commands
				.listSessions({ scopeId: input.workspaceId })
				.filter((row) => row.live),
		).toHaveLength(1);
	} finally {
		await runtime.dispose();
	}
});
test("a saved conversation receives the retry only on the same native id", async () => {
	for (const wrongId of [true, false]) {
		const { caller, runtime, input, agents } = await failedChat({
			saved: true,
			crashed: true,
			wrongId,
		});
		try {
			const next = await caller.recoverTurn(input);
			expect(Boolean(next)).toBe(!wrongId);
			expect(agents[1]?.prompted).toEqual(wrongId ? [] : [content]);
		} finally {
			await runtime.dispose();
		}
	}
});

test("failed startup or a changed native id keeps the signed-out conversation open", async () => {
	for (const wrongId of [true, false]) {
		const { caller, runtime, input, source, agents } = await failedChat({
			saved: true,
			crashed: false,
			wrongId,
			failStart: !wrongId,
		});
		try {
			expect(await caller.recoverTurn(input)).toBeNull();
			expect(runtime.live.get(input.sessionId)).toBe(source);
			expect(runtime.sessions.get(input.sessionId)?.closedAt).toBeNull();
			expect(
				runtime.commands
					.listSessions({ scopeId: input.workspaceId })
					.filter((row) => row.live),
			).toHaveLength(1);
			expect(agents[1]?.prompted).toEqual([]);
		} finally {
			await runtime.dispose();
		}
	}
});

test("a staged retry cannot take over a saved launch before acceptance", async () => {
	const terminalId = "shared-launch";
	const { runtime, input } = await failedChat({ terminalId, saved: true });
	try {
		const recovery = runtime.commands.recoverTurn({
			...input,
			cwd: "/tmp/workspace",
		});
		const launch = runtime.commands.createSession({
			commandId: randomUUID(),
			scopeId: input.workspaceId,
			cwd: "/tmp/workspace",
			harness: FAKE_HARNESS,
			terminalId,
			reuseLaunchChat: true,
		});
		const restored = runtime.sessions
			.listByScope(input.workspaceId)
			.filter((row) => !row.closedAt)
			.map((row) => row.sessionId);
		const accepted = await recovery;
		expect(accepted).toBeTruthy();
		expect(launch.sessionId).toBe(input.sessionId);
		expect(restored).toEqual([input.sessionId]);
		expect(
			runtime.sessions.findByLaunchTerminal(input.workspaceId, terminalId),
		).toMatchObject({ sessionId: accepted });
	} finally {
		await runtime.dispose();
	}
});

test("concurrent retries start only one replacement for a saved conversation", async () => {
	const { runtime, input, agents } = await failedChat({
		saved: true,
		crashed: true,
	});
	try {
		const retry = () =>
			runtime.commands.recoverTurn({
				...input,
				cwd: "/tmp/workspace",
				commandId: randomUUID(),
			});
		const [accepted, duplicate] = await Promise.all([retry(), retry()]);
		expect(agents).toHaveLength(2);
		expect(accepted).toBeTruthy();
		expect(duplicate).toBeNull();
		expect(agents[1]?.prompted).toEqual([content]);
	} finally {
		await runtime.dispose();
	}
});

test("the replacement owns the launch as soon as its retry prompt is durable", async () => {
	let openAtAppend: string[] | undefined;
	const terminalId = "saved-launch";
	const { runtime, input, caller } = await failedChat({
		saved: true,
		terminalId,
		onAppend({ event }) {
			if (
				event.type !== "item" ||
				event.item.kind !== "user_message" ||
				event.item.clientId === "first"
			)
				return;
			openAtAppend ??= runtime.sessions
				.listByScope(input.workspaceId)
				.filter((row) => !row.closedAt && row.launchTerminalId === terminalId)
				.map((row) => row.sessionId);
		},
	});
	try {
		const next = await caller.recoverTurn(input);
		expect(next).toBeTruthy();
		if (next) expect(openAtAppend).toEqual([next]);
	} finally {
		await runtime.dispose();
	}
});

test("Resume cannot start a saved agent while Continue is preparing it", async () => {
	const { runtime, input, agents } = await failedChat({
		saved: true,
		crashed: true,
	});
	try {
		const cwd = "/tmp/workspace";
		const retry = runtime.commands.recoverTurn({ ...input, cwd });
		const resume = { cwd, harnessSessionId: "native" };
		expect(() =>
			runtime.commands.createSession({
				cwd,
				commandId: randomUUID(),
				scopeId: input.workspaceId,
				harness: FAKE_HARNESS,
				resume: { harnessSessionId: "native" },
			}),
		).toThrow("recovery");
		expect(() =>
			runtime.commands.continueSession({
				...resume,
				sessionId: input.sessionId,
			}),
		).toThrow("recovery");
		expect(await retry).toBeTruthy();
		expect(agents).toHaveLength(2);
	} finally {
		await runtime.dispose();
	}
});

test("an abandoned retry cannot reopen during adapter shutdown", async () => {
	const { runtime, source, input, agents } = await failedChat({ saved: true });
	try {
		const cwd = "/tmp/workspace";
		const retry = runtime.commands.recoverTurn({ ...input, cwd });
		const staged = runtime.sessions
			.listByScope(input.workspaceId)
			.find((r) => r.sessionId !== input.sessionId);
		const adapter = agents[1];
		if (!staged || !adapter) throw new Error("Missing staged agent");
		const dispose = adapter.dispose.bind(adapter);
		let blocked = false;
		adapter.dispose = async () => {
			try {
				runtime.commands.continueSession({
					sessionId: staged.sessionId,
					cwd,
					harnessSessionId: "native",
				});
			} catch {
				blocked = true;
			}
			await dispose();
		};
		source.prompt([{ type: "text", text: "new" }], "second");
		expect(await retry).toBeNull();
		expect(blocked).toBe(true);
		expect(runtime.live.get(staged.sessionId)).toBeNull();
		expect(runtime.sessions.get(staged.sessionId)).toBeNull();
	} finally {
		await runtime.dispose();
	}
});

test.each([
	"before",
	"after",
])("a failure %s the retry commit leaves exactly one open session", async (phase) => {
	const { runtime, input, agents } = await failedChat({ saved: true });
	try {
		const recover = () =>
			runtime.commands.recoverTurn({ ...input, cwd: "/tmp/workspace" });
		if (phase === "before") {
			const append = runtime.journal.appendEnvelope.bind(runtime.journal);
			runtime.journal.appendEnvelope = (id, event, handoff) => {
				if (handoff) throw new Error("injected failure");
				return append(id, event);
			};
			await expect(recover()).rejects.toThrow("injected failure");
			expect(agents[1]?.prompted).toEqual([]);
		} else {
			let failed = false;
			const publish = runtime.subscriptions.publish.bind(runtime.subscriptions);
			runtime.subscriptions.publish = (envelope) => {
				if (
					!failed &&
					isDurableEnvelope(envelope) &&
					envelope.event.type === "item" &&
					envelope.event.item.kind === "user_message" &&
					envelope.event.item.clientId === input.commandId
				) {
					failed = true;
					throw new Error("injected subscription failure");
				}
				publish(envelope);
			};
			expect(await recover()).toBeTruthy();
			expect(failed).toBe(true);
			expect(agents[1]?.prompted).toEqual([content]);
		}
		const rows = runtime.sessions.listByScope(input.workspaceId);
		const owner =
			phase === "before"
				? input.sessionId
				: rows.find((row) => row.sessionId !== input.sessionId)?.sessionId;
		if (!owner) throw new Error("Missing owner");
		expect(
			rows.filter((r) => runtime.live.get(r.sessionId)).map((r) => r.sessionId),
		).toEqual([owner]);
		expect(rows.filter((r) => !r.closedAt).map((r) => r.sessionId)).toEqual([
			owner,
		]);
		expect(rows).toHaveLength(phase === "before" ? 1 : 2);
	} finally {
		await runtime.dispose();
	}
});

test("a relaunch waits for recovery without stopping the source", async () => {
	const { runtime, input, source } = await failedChat({ saved: true });
	try {
		expect(runtime.commands.canRelaunchSession(input.sessionId)).toBe(true);
		const retry = runtime.commands.recoverTurn({
			...input,
			cwd: "/tmp/workspace",
		});
		const canRelaunch = runtime.commands.canRelaunchSession(input.sessionId);
		const relaunch = runtime.commands.relaunchSession(input.sessionId);
		const held = runtime.live.get(input.sessionId) === source;
		expect(await relaunch).toBe(false);
		expect(canRelaunch).toBe(false);
		expect(held).toBe(true);
		expect(await retry).toBeTruthy();
	} finally {
		await runtime.dispose();
	}
});

test("a saved launch survives a different live terminal", async () => {
	const { runtime, input, caller } = await failedChat({
		terminalId: "resume",
		saved: true,
	});
	try {
		markSessionOpen(runtime.db, input.sessionId, "original");
		const next = await caller.recoverTurn(input);
		if (!next) throw new Error("Missing replacement");
		expect(
			runtime.sessions.findByLaunchTerminal(input.workspaceId, "original")
				?.sessionId,
		).toBe(next);
	} finally {
		await runtime.dispose();
	}
});

test("a dead launch without a provider id cannot start twice during recovery", async () => {
	const terminalId = "replay";
	const { runtime, input, agents } = await failedChat({
		terminalId,
		crashed: true,
	});
	try {
		const cwd = "/tmp/workspace";
		const retry = runtime.commands.recoverTurn({ ...input, cwd });
		const replay = () =>
			runtime.commands.createSession({
				commandId: randomUUID(),
				scopeId: input.workspaceId,
				cwd,
				harness: FAKE_HARNESS,
				terminalId,
				reuseLaunchChat: true,
			});
		expect(replay).toThrow("recovery");
		const next = await retry;
		expect(next).toBe(replay().sessionId);
		expect(agents).toHaveLength(2);
	} finally {
		await runtime.dispose();
	}
});
