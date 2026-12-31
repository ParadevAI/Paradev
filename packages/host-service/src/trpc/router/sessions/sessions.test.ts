import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import {
	type ChatRuntime,
	FakeHarness,
	type FakeHarnessScript,
	type HarnessFactoryOptions,
	type HarnessStartOptions,
} from "@superset/chat-runtime";
import { createTestRuntime, waitFor } from "@superset/chat-runtime/testing";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { TerminalAgentStore } from "../../../terminal-agents";
import type { HostServiceContext } from "../../../types";
import { createChatSessionInWorkspace } from "./session-service";
import { sessionsRouter } from "./sessions";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const OTHER_WORKSPACE = "22222222-2222-4222-8222-222222222222";
let runtime: ChatRuntime;
let db: HostDb;
let startDead: boolean;
let launches: HarnessFactoryOptions[];
class SessionHarness extends FakeHarness {
	failTurn() {
		this.emit({
			kind: "turn",
			turn: {
				id: "t1",
				status: "failed",
				startedAtMs: 1,
				error: { kind: "session_lost", message: "Session lost" },
			},
		});
		this.emit({ kind: "session", session: { status: "dead" } });
	}
}

let harnesses: SessionHarness[];
let script: Pick<FakeHarnessScript, "turns" | "steer">;
let starts: HarnessStartOptions[];
let reportedModel: string | undefined;
let limited = false;
let caller: ReturnType<typeof sessionsRouter.createCaller>;
let ctx: HostServiceContext;

beforeEach(() => {
	startDead = false;
	reportedModel = undefined;
	limited = false;
	launches = [];
	harnesses = [];
	script = { turns: [[], []] };
	starts = [];
	const sqlite = new Database(":memory:");
	db = drizzle(sqlite, { schema }) as unknown as HostDb;
	migrate(db as never, {
		migrationsFolder: resolve(import.meta.dir, "../../../../drizzle"),
	});
	db.insert(schema.projects).values({ id: "project", repoPath: "/repo" }).run();
	for (const id of [WORKSPACE, OTHER_WORKSPACE])
		db.insert(schema.workspaces)
			.values({
				id,
				createdByUserId: "owner",
				projectId: "project",
				worktreePath: "/repo",
				branch: "main",
				name: "fixture",
			})
			.run();
	db.insert(schema.hostAgentConfigs)
		.values({
			id: "claude-config",
			presetId: "claude",
			command: "claude",
			promptTransport: "argv",
			label: "Claude",
			displayOrder: 0,
		})
		.run();
	const terminalAgentStore = new TerminalAgentStore();
	runtime = createTestRuntime({
		observer: {
			started: (options) => {
				if (options.terminalId)
					terminalAgentStore.recordChatEvent({
						terminalId: options.terminalId,
						workspaceId: options.scopeId,
						agentId: "claude",
						chatSessionId: options.sessionId,
						eventType: "Stop",
						occurredAt: Date.now(),
					});
			},
			published() {},
			stopped() {},
		},
		harnesses: new Map([
			[
				"claude-acp",
				(options: HarnessFactoryOptions) => {
					launches.push(options);
					const harness = new SessionHarness({
						start: [
							{
								kind: "session",
								session: {
									status: startDead ? "dead" : "idle",
									modelId: reportedModel,
									usageLimit: limited ? { hitAtMs: 1 } : undefined,
									harnessSessionId:
										options.resume?.harnessSessionId ??
										`native-${options.sessionId}`,
								},
							},
						],
						...script,
					});
					harnesses.push(harness);
					const start = harness.start.bind(harness);
					harness.start = (startOptions) => {
						starts.push(startOptions);
						return start(startOptions);
					};
					return harness;
				},
			],
		]),
	});
	ctx = {
		db,
		runtime: { chat: () => runtime },
		terminalAgentStore,
		isAuthenticated: true,
		userId: "owner",
	} as unknown as HostServiceContext;
	caller = sessionsRouter.createCaller(ctx);
});
afterEach(async () => {
	await runtime.dispose();
});

describe("sessions router", () => {
	test("routes questions only to the live chat in the given workspace and terminal", async () => {
		const { terminalId } = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		const target = { workspaceId: WORKSPACE, terminalId };
		expect(await caller.questions(target)).toEqual({ questions: [] });
		await expect(
			caller.questions({ ...target, workspaceId: OTHER_WORKSPACE }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		await expect(
			caller.questions({ ...target, withdraw: "unknown" }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	test("uses the fallback model only when the previous chat is gone", async () => {
		const input = {
			workspaceId: WORKSPACE,
			agent: "claude",
			pinnedModel: "claude-sonnet-4-6",
			prompt: "",
		};
		reportedModel = input.pinnedModel;
		const created = await caller.create({
			...input,
			continueSessionId: "missing",
		});
		await waitFor(
			() => runtime.live.get(created.sessionId)?.state.status === "idle",
		);
		expect(starts[0]?.modelId).toBe(input.pinnedModel);
		const continued = await caller.create({
			...input,
			prompt: "Continue",
			continueSessionId: created.sessionId,
		});
		expect(continued.sessionId).toBe(created.sessionId);
	});

	test("does not queue a pinned prompt in a usage-limited conversation", async () => {
		reportedModel = "sonnet";
		limited = true;
		const input = { workspaceId: WORKSPACE, agent: "claude" };
		const first = await caller.create(input);
		await waitFor(
			() => runtime.live.get(first.sessionId)?.state.status === "idle",
		);
		limited = false;
		const next = await caller.create({
			...input,
			continueSessionId: first.sessionId,
			prompt: "Continue",
			pinnedModel: "sonnet",
		});
		expect(next.sessionId).not.toBe(first.sessionId);
		expect(runtime.live.get(first.sessionId)?.queuedCount).toBe(0);
	});

	test("does not reuse a model the agent has yet to confirm", async () => {
		reportedModel = "sonnet";
		const input = { workspaceId: WORKSPACE, agent: "claude" };
		const first = await caller.create(input);
		await waitFor(
			() => runtime.live.get(first.sessionId)?.state.status === "idle",
		);
		const harness = harnesses[0];
		if (!harness) throw new Error("Expected a live chat");
		Object.assign(harness, { hasConfirmedModel: () => false });
		const next = await caller.create({
			...input,
			continueSessionId: first.sessionId,
			prompt: "Continue",
			pinnedModel: "sonnet",
		});
		expect(next.sessionId).not.toBe(first.sessionId);
		expect(starts.at(-1)?.modelId).toBe("sonnet");
	});

	test.each([
		"busy",
		"queued",
		"failed",
	])("leaves earlier prompts alone in a %s pinned chat", async (state) => {
		const queued = state !== "busy";
		reportedModel = "sonnet";
		script = {
			turns: [
				[
					{
						kind: "turn",
						turn: { id: "t1", status: "running", startedAtMs: 1 },
					},
				],
			],
		};
		const input = { workspaceId: WORKSPACE, agent: "claude" };
		const first = await caller.create(input);
		const sessionId = first.sessionId;
		await waitFor(() => runtime.live.get(sessionId)?.state.status === "idle");
		await caller.send({ workspaceId: WORKSPACE, sessionId, prompt: "Start" });
		await waitFor(
			() => runtime.live.get(sessionId)?.turn?.status === "running",
		);
		if (queued)
			await caller.send({
				workspaceId: WORKSPACE,
				sessionId,
				prompt: "Later",
				mode: "queue",
			});
		if (state === "failed") {
			harnesses[0]?.failTurn();
			await waitFor(() => runtime.sessions.get(sessionId)?.status === "dead");
			expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(1);
		}
		const next = await caller.create({
			...input,
			continueSessionId: sessionId,
			prompt: "Continue",
			pinnedModel: "sonnet",
		});
		expect(next.sessionId).not.toBe(sessionId);
		expect(runtime.sessions.get(sessionId)?.queuedCount).toBe(queued ? 1 : 0);
	});

	test("starts a new chat if the running conversation has a different model", async () => {
		reportedModel = "other-model";
		const input = { workspaceId: WORKSPACE, agent: "claude" };
		const first = await caller.create(input);
		await waitFor(
			() => runtime.live.get(first.sessionId)?.state.status === "idle",
		);
		const next = await caller.create({
			...input,
			continueSessionId: first.sessionId,
			prompt: "Continue",
			pinnedModel: "sonnet",
		});
		expect(next.sessionId).not.toBe(first.sessionId);
		expect(starts.at(-1)?.modelId).toBe("sonnet");
	});

	test("does not restart a disposed chat when a pinned model is requested", async () => {
		reportedModel = "other-model";
		const input = { workspaceId: WORKSPACE, agent: "claude" };
		const first = await caller.create(input);
		await waitFor(
			() => runtime.live.get(first.sessionId)?.state.status === "idle",
		);
		await runtime.live.dispose(first.sessionId);
		const next = await caller.create({
			...input,
			continueSessionId: first.sessionId,
			prompt: "Continue",
			pinnedModel: "sonnet",
		});
		expect(next.sessionId).not.toBe(first.sessionId);
		expect(runtime.live.get(first.sessionId)).toBeNull();
		expect(starts.at(-1)?.modelId).toBe("sonnet");
	});

	test("continues the same conversation for a second config of the provider", async () => {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "second-claude-config",
				presetId: "claude",
				command: "claude",
				promptTransport: "argv",
				label: "Claude work",
				displayOrder: 1,
			})
			.run();
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "second-claude-config",
		});
		await waitFor(
			() => runtime.live.get(created.sessionId)?.state.status === "idle",
		);
		const continued = await caller.create({
			workspaceId: WORKSPACE,
			agent: "second-claude-config",
			continueSessionId: created.sessionId,
			prompt: "Continue the same work",
		});
		expect(continued.sessionId).toBe(created.sessionId);
		expect(launches).toHaveLength(1);
	});

	test("does not prompt a dead adapter, and resume restarts it under the same chat", async () => {
		startDead = true;
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		await waitFor(
			() => runtime.live.get(created.sessionId)?.state.status === "dead",
		);
		await expect(
			caller.send({
				workspaceId: WORKSPACE,
				sessionId: created.sessionId,
				prompt: "hello",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
		startDead = false;
		const resumed = await caller.resume({
			workspaceId: WORKSPACE,
			sessionId: created.sessionId,
		});
		expect(resumed.sessionId).toBe(created.sessionId);
		await waitFor(
			() => runtime.live.get(created.sessionId)?.state.status === "idle",
		);
		const continued = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
			continueSessionId: created.sessionId,
			prompt: "continue",
		});
		expect(continued.sessionId).toBe(created.sessionId);
		expect(launches).toHaveLength(2);
	});
	test("an owner launching a chat reactivates an archive made during launch", async () => {
		(ctx as unknown as { eventBus: unknown }).eventBus = {
			broadcastWorkspaceChanged: () => {},
		};
		const commands = runtime.commands;
		const create = commands.createSession.bind(commands);
		commands.createSession = (input) => {
			db.update(schema.workspaces)
				.set({ archivedAt: 1, archiveReason: "user" })
				.where(eq(schema.workspaces.id, WORKSPACE))
				.run();
			return create(input);
		};
		await caller.create({ workspaceId: WORKSPACE, agent: "claude" });
		expect(
			db
				.select()
				.from(schema.workspaces)
				.where(eq(schema.workspaces.id, WORKSPACE))
				.get()?.archivedAt,
		).toBeNull();
	});
	test("a teammate archive during chat setup stops launch before creating the chat", async () => {
		const started = createChatSessionInWorkspace(ctx, {
			workspaceId: WORKSPACE,
			agent: "claude",
			continueSessionId: "missing",
			prompt: "",
		});
		db.update(schema.workspaces)
			.set({ createdByUserId: "other", archivedAt: 1, archiveReason: "user" })
			.where(eq(schema.workspaces.id, WORKSPACE))
			.run();
		await expect(started).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(await caller.list({ workspaceId: WORKSPACE })).toHaveLength(0);
	});
	test("does not start a chat in a teammate's archive", async () => {
		db.update(schema.workspaces)
			.set({ createdByUserId: "other", archivedAt: 1, archiveReason: "user" })
			.where(eq(schema.workspaces.id, WORKSPACE))
			.run();
		await expect(
			caller.create({ workspaceId: WORKSPACE, agent: "claude" }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(await caller.list({ workspaceId: WORKSPACE })).toHaveLength(0);
	});
	test("creating, sending to or resuming a chat in an archived workspace unarchives it", async () => {
		(ctx as unknown as { eventBus: unknown }).eventBus = {
			broadcastWorkspaceChanged: () => {},
		};
		const archive = () =>
			db
				.update(schema.workspaces)
				.set({ archivedAt: Date.now(), archiveReason: "user" })
				.where(eq(schema.workspaces.id, WORKSPACE))
				.run();
		const isArchived = () =>
			db
				.select({ archivedAt: schema.workspaces.archivedAt })
				.from(schema.workspaces)
				.where(eq(schema.workspaces.id, WORKSPACE))
				.get()?.archivedAt != null;

		archive();
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		expect(isArchived()).toBe(false);
		await waitFor(
			() => runtime.live.get(created.sessionId)?.state.status === "idle",
		);

		archive();
		await caller.send({
			workspaceId: WORKSPACE,
			sessionId: created.sessionId,
			prompt: "hello",
		});
		expect(isArchived()).toBe(false);

		await runtime.live.get(created.sessionId)?.dispose();
		archive();
		await caller.resume({
			workspaceId: WORKSPACE,
			sessionId: created.sessionId,
		});
		expect(isArchived()).toBe(false);
	});

	test("rejects unsupported agents without terminal fallback", async () => {
		expect(await caller.capabilities({ agent: "unsupported" })).toEqual({
			supported: false,
			supportsPinnedModel: true,
		});
		await expect(
			caller.create({ workspaceId: WORKSPACE, agent: "unsupported" }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		expect(launches).toHaveLength(0);
	});

	test("creates an ACP session with a real session id and deduplicates the initial prompt", async () => {
		const input = {
			workspaceId: WORKSPACE,
			agent: "claude",
			commandId: crypto.randomUUID(),
			prompt: "Review this change",
		};
		const created = await caller.create(input);
		await waitFor(
			() => runtime.sessions.get(created.sessionId)?.harnessSessionId != null,
		);
		const repeated = await caller.create(input);
		expect(repeated).toEqual(created);
		expect(created.kind).toBe("chat");
		expect(created.terminalId).not.toBe(created.sessionId);
		expect(launches).toHaveLength(1);
		expect(launches[0]?.harness).toBe("claude-acp");
		const page = await caller.read({
			workspaceId: WORKSPACE,
			sessionId: created.sessionId,
		});
		expect(
			page.ok &&
				page.envelopes.filter(
					(entry) =>
						entry.event.type === "item" &&
						entry.event.item.kind === "user_message",
				),
		).toHaveLength(1);
	});

	test("starts the agent at the reasoning effort the caller asked for", async () => {
		const created = await createChatSessionInWorkspace(ctx, {
			workspaceId: WORKSPACE,
			agent: "claude",
			prompt: "go",
			effort: "high",
		});
		expect(created.kind).toBe("chat");
		await waitFor(() => starts.length > 0);
		expect(starts[0]?.effortId).toBe("high");
	});

	test("launches under the terminal id a cloud launch was promised", async () => {
		const terminalId = crypto.randomUUID();
		const created = await createChatSessionInWorkspace(
			ctx,
			{ workspaceId: WORKSPACE, agent: "claude", prompt: "go" },
			{ terminalId },
		);
		expect(created.terminalId).toBe(terminalId);
		expect(runtime.live.get(created.sessionId)?.terminalId).toBe(terminalId);
	});

	test("send joins the running turn in steer mode and waits for it in queue mode", async () => {
		script = {
			steer: true,
			turns: [
				[
					{
						kind: "turn",
						turn: { id: "t1", status: "running", startedAtMs: 1 },
					},
				],
			],
		};
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		const input = { workspaceId: WORKSPACE, sessionId: created.sessionId };
		await waitFor(
			() => runtime.live.get(created.sessionId)?.state.status === "idle",
		);
		expect(await caller.send({ ...input, prompt: "Start" })).toMatchObject({
			queued: false,
			steered: false,
		});
		await waitFor(
			() => runtime.live.get(created.sessionId)?.turn?.status === "running",
		);

		expect(
			await caller.send({ ...input, prompt: "Change course", mode: "steer" }),
		).toMatchObject({ queued: false, steered: true });
		await waitFor(() => harnesses[0]?.steered.length === 1);
		expect(harnesses[0]?.steered).toEqual(["Change course"]);

		expect(await caller.send({ ...input, prompt: "Later" })).toMatchObject({
			queued: true,
			steered: false,
		});
		expect(harnesses[0]?.steered).toEqual(["Change course"]);
	});

	test("send in steer mode interrupts the turn of an agent that cannot steer", async () => {
		script = {
			turns: [
				[
					{
						kind: "turn",
						turn: { id: "t1", status: "running", startedAtMs: 1 },
					},
				],
				[
					{
						kind: "turn",
						turn: { id: "t2", status: "running", startedAtMs: 2 },
					},
				],
			],
		};
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		const input = { workspaceId: WORKSPACE, sessionId: created.sessionId };
		await waitFor(
			() => runtime.live.get(created.sessionId)?.state.status === "idle",
		);
		await caller.send({ ...input, prompt: "Start" });
		await waitFor(
			() => runtime.live.get(created.sessionId)?.turn?.status === "running",
		);

		expect(
			await caller.send({ ...input, prompt: "Change course", mode: "steer" }),
		).toMatchObject({ queued: true, steered: true });
		await waitFor(() => harnesses[0]?.prompted.length === 2);
		expect(harnesses[0]?.steered).toEqual([]);
		await waitFor(
			() => runtime.sessions.get(created.sessionId)?.queuedCount === 0,
		);
		expect(runtime.live.get(created.sessionId)?.turn?.id).toBe("t2");
	});

	test("pages read with the before cursor without duplicate or lost events", async () => {
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		const input = { workspaceId: WORKSPACE, sessionId: created.sessionId };
		await waitFor(
			() => runtime.live.get(created.sessionId)?.state.status === "idle",
		);
		for (const prompt of ["First", "Second", "Third", "Fourth"]) {
			await caller.send({ ...input, prompt });
		}
		const newest = await caller.read({ ...input, limit: 2 });
		if (!newest.ok || !newest.nextBefore) throw new Error("expected a page");
		const older = await caller.read({
			...input,
			limit: 2,
			before: newest.nextBefore,
		});
		if (!older.ok) throw new Error(older.reset);
		const full = await caller.read(input);
		if (!full.ok) throw new Error(full.reset);
		const seqs = (page: { envelopes: { cursor: { seq: number } }[] }) =>
			page.envelopes.map((entry) => entry.cursor.seq);
		const newestSeq = seqs(newest).at(-1) ?? -1;

		expect(older.nextBefore).toEqual(older.envelopes[0]?.cursor ?? null);
		expect([...seqs(older), ...seqs(newest)]).toEqual(
			seqs(full)
				.filter((seq) => seq <= newestSeq)
				.slice(-4),
		);

		await expect(
			caller.read({
				...input,
				workspaceId: OTHER_WORKSPACE,
				before: newest.nextBefore,
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		await expect(
			caller.read({ ...input, before: { epoch: "", seq: -1 } }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("scopes read, send and close to the requested workspace", async () => {
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		expect(await caller.list({ workspaceId: OTHER_WORKSPACE })).toEqual([]);
		const input = {
			workspaceId: OTHER_WORKSPACE,
			sessionId: created.sessionId,
		};
		await expect(caller.get(input)).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
		await expect(
			caller.send({ ...input, prompt: "wrong workspace" }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		await expect(caller.close(input)).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
		expect(runtime.live.get(created.sessionId)).not.toBeNull();
	});

	test("continues a live chat by session id and resumes a stopped one under the same id", async () => {
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		await waitFor(
			() => runtime.sessions.get(created.sessionId)?.status === "idle",
		);
		const continued = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
			continueSessionId: created.sessionId,
			prompt: "Continue",
		});
		expect(continued.sessionId).toBe(created.sessionId);
		expect(launches).toHaveLength(1);
		await caller.close({
			workspaceId: WORKSPACE,
			sessionId: created.sessionId,
		});
		await expect(
			caller.send({
				workspaceId: WORKSPACE,
				sessionId: created.sessionId,
				prompt: "stopped",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
		const resumed = await caller.resume({
			workspaceId: WORKSPACE,
			sessionId: created.sessionId,
		});
		expect(resumed.sessionId).toBe(created.sessionId);
		expect(runtime.sessions.get(created.sessionId)?.closedAt).toBeNull();
		expect(launches[1]?.resume?.harnessSessionId).toBe(
			`native-${created.sessionId}`,
		);
		expect(await caller.list({ workspaceId: WORKSPACE })).toHaveLength(1);
	});

	test("resume hands back the chat that already runs the conversation", async () => {
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		await waitFor(
			() => runtime.sessions.get(created.sessionId)?.harnessSessionId != null,
		);
		await runtime.live.dispose(created.sessionId);
		const other = runtime.commands.createSession({
			commandId: crypto.randomUUID(),
			scopeId: WORKSPACE,
			cwd: "/repo",
			harness: "claude-acp",
			agentConfigId: "claude-config",
			resume: { harnessSessionId: `native-${created.sessionId}` },
		});
		await waitFor(
			() => runtime.live.get(other.sessionId)?.state.status === "idle",
		);

		const resumed = await caller.resume({
			workspaceId: WORKSPACE,
			sessionId: created.sessionId,
		});

		expect(resumed.sessionId).toBe(other.sessionId);
		expect(launches).toHaveLength(2);
	});
	test("continues a chat that stopped with the host by reopening its conversation", async () => {
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		await waitFor(
			() => runtime.sessions.get(created.sessionId)?.harnessSessionId != null,
		);
		await runtime.live.dispose(created.sessionId);
		expect(runtime.sessions.get(created.sessionId)?.closedAt).toBeNull();

		const continued = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
			continueSessionId: created.sessionId,
			prompt: "Continue",
		});

		expect(continued.sessionId).toBe(created.sessionId);
		expect(launches[1]?.resume?.harnessSessionId).toBe(
			`native-${created.sessionId}`,
		);
		expect(launches[1]?.agentConfigId).toBe(launches[0]?.agentConfigId);
		expect(await caller.list({ workspaceId: WORKSPACE })).toHaveLength(1);
		const page = await caller.read({
			workspaceId: WORKSPACE,
			sessionId: created.sessionId,
		});
		expect(
			page.ok &&
				page.envelopes.filter(
					(entry) =>
						entry.event.type === "item" &&
						entry.event.item.kind === "user_message",
				),
		).toHaveLength(1);
	});

	test("continues the chat that took over a stopped chat's conversation", async () => {
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		await waitFor(
			() => runtime.sessions.get(created.sessionId)?.harnessSessionId != null,
		);
		await runtime.live.dispose(created.sessionId);
		const successor = runtime.commands.createSession({
			commandId: crypto.randomUUID(),
			scopeId: WORKSPACE,
			cwd: "/repo",
			harness: "claude-acp",
			agentConfigId: "claude-config",
			terminalId: crypto.randomUUID(),
			modelId: "claude-other-model",
			resume: {
				harnessSessionId: `native-${created.sessionId}`,
				replacesSessionId: created.sessionId,
			},
		});
		await waitFor(
			() => runtime.sessions.get(created.sessionId)?.closedAt != null,
		);
		const input = {
			workspaceId: WORKSPACE,
			agent: "claude",
			continueSessionId: created.sessionId,
			prompt: "Continue",
		};

		await waitFor(
			() => runtime.live.get(successor.sessionId)?.state.status === "idle",
		);
		expect((await caller.create(input)).sessionId).toBe(successor.sessionId);

		await runtime.live.dispose(successor.sessionId);
		expect((await caller.create(input)).sessionId).toBe(successor.sessionId);
		expect(launches).toHaveLength(3);
	});

	test("starts a new chat when the one to continue was closed", async () => {
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		await waitFor(
			() => runtime.sessions.get(created.sessionId)?.harnessSessionId != null,
		);
		await caller.close({
			workspaceId: WORKSPACE,
			sessionId: created.sessionId,
		});

		await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
			continueSessionId: created.sessionId,
			prompt: "Continue",
		});

		expect(launches[1]?.resume).toBeUndefined();
	});

	test("resumes on the stored config, else on the default account with a notice", async () => {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "personal-config",
				presetId: "custom",
				command: "claude",
				promptTransport: "argv",
				label: "Claude (personal)",
				displayOrder: 1,
			})
			.run();
		const stopAndResume = async (sessionId: string) => {
			await waitFor(() => runtime.sessions.get(sessionId)?.status === "idle");
			await caller.close({ workspaceId: WORKSPACE, sessionId });
			return caller.resume({ workspaceId: WORKSPACE, sessionId });
		};
		const created = await caller.create({
			workspaceId: WORKSPACE,
			agent: "personal-config",
		});
		const second = await caller.create({
			workspaceId: WORKSPACE,
			agent: "personal-config",
		});
		const kept = await stopAndResume(created.sessionId);
		expect(launches.at(-1)?.agentConfigId).toBe("personal-config");
		expect("notice" in kept).toBe(false);

		db.update(schema.hostAgentConfigs)
			.set({ command: "codex" })
			.where(eq(schema.hostAgentConfigs.id, "personal-config"))
			.run();
		const moved = await stopAndResume(kept.sessionId);
		expect("notice" in moved && moved.notice).toContain("no longer runs");
		expect(launches.at(-1)?.agentConfigId).toBeUndefined();
		expect(runtime.sessions.get(moved.sessionId)?.agentConfigId).toBeNull();
		expect(launches.at(-1)?.resume?.harnessSessionId).toBe(
			`native-${created.sessionId}`,
		);

		const again = await stopAndResume(moved.sessionId);
		expect("notice" in again).toBe(false);

		db.delete(schema.hostAgentConfigs)
			.where(eq(schema.hostAgentConfigs.id, "personal-config"))
			.run();
		const deleted = await stopAndResume(second.sessionId);
		expect("notice" in deleted && deleted.notice).toContain("was deleted");
		expect(launches.at(-1)?.agentConfigId).toBeUndefined();
	});
});
