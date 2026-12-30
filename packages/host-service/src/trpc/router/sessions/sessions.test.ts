import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import {
	type ChatRuntime,
	FakeHarness,
	type FakeHarnessScript,
	type HarnessFactoryOptions,
	type HarnessStartOptions,
	type ScriptedEvent,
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
import { pendingRequests } from "./utils/pendingRequests";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const OTHER_WORKSPACE = "22222222-2222-4222-8222-222222222222";
let runtime: ChatRuntime;
let db: HostDb;
let startDead: boolean;
let launches: HarnessFactoryOptions[];
class SessionHarness extends FakeHarness {
	private readonly taken = new Set<string>();
	/** The real adapters ignore an answer to a closed request; the fake throws. */
	respondToApproval(approvalId: string, decision: Decision) {
		if (this.taken.has(approvalId)) return;
		this.taken.add(approvalId);
		super.respondToApproval(approvalId, decision);
	}
	push(event: ScriptedEvent) {
		this.emit(event);
	}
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
	} as unknown as HostServiceContext;
	caller = sessionsRouter.createCaller(ctx);
});
afterEach(async () => {
	await runtime.dispose();
});

describe("sessions router", () => {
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

describe("pending requests", () => {
	const running: ScriptedEvent = {
		kind: "turn",
		turn: { id: "t1", status: "running", startedAtMs: 1 },
	};
	const COMMAND = "node scripts/clean.js";
	const tool: ScriptedEvent = {
		kind: "item",
		turnId: "t1",
		item: {
			id: "tool-1",
			kind: "tool_call",
			title: "Clean",
			toolKind: "execute",
			toolName: "Bash",
			status: "running",
			content: [],
			rawInput: { command: COMMAND },
			startedAtMs: 1,
		},
	};
	const request = (fields: Partial<ApprovalRequest>): ScriptedEvent => ({
		kind: "item",
		turnId: "t1",
		item: {
			id: "permission-1",
			kind: "approval_request",
			targetItemId: null,
			title: "Run a command",
			status: "pending",
			startedAtMs: 1,
			...fields,
		},
	});
	const permission = request({
		targetItemId: "tool-1",
		reason: "Removes build output",
		options: [
			{ optionId: "always", label: "Always allow", kind: "allow_always" },
			{ optionId: "once", label: "Allow", kind: "allow_once" },
			{ optionId: "no", label: "Deny", kind: "reject_once" },
		],
	});
	const question = request({
		id: "question-1",
		title: "Which colour?",
		form: {
			message: "Which colour?",
			fields: [
				{
					id: "colour",
					title: "Colour",
					input: "single",
					required: true,
					options: [
						{ value: "r", label: "Red" },
						{ value: "b", label: "Blue" },
					],
				},
			],
		},
	});

	async function blockedChat(...turns: ScriptedEvent[][]) {
		script = { ...script, turns: [...turns, [], []] };
		const { sessionId } = await caller.create({
			workspaceId: WORKSPACE,
			agent: "claude",
		});
		const chat = { workspaceId: WORKSPACE, sessionId };
		await waitFor(() => runtime.live.get(sessionId)?.state.status === "idle");
		await caller.send({ ...chat, prompt: "Start" });
		await waitFor(() => pendingRequests(runtime, sessionId).length > 0);
		return chat;
	}
	const accept = { type: "accept" as const };

	test("list, get and read say what a blocked agent asks", async () => {
		const chat = await blockedChat([running, tool, permission]);
		const expected = [
			{
				id: "permission-1",
				kind: "permission",
				status: "pending",
				blocking: true,
				title: "Run a command",
				reason: "Removes build output",
				tool: {
					name: "Bash",
					kind: "execute",
					title: "Clean",
					command: COMMAND,
					input: { command: COMMAND },
				},
				detail: [],
				options: [
					{ id: "always", label: "Always allow", kind: "allow_always" },
					{ id: "once", label: "Allow", kind: "allow_once" },
					{ id: "no", label: "Deny", kind: "reject_once" },
				],
				fields: [],
				requestedAtMs: 1,
			},
		];
		const [listed] = await caller.list({ workspaceId: WORKSPACE });
		expect(listed?.pendingRequests).toEqual(expected as never);
		expect((await caller.get(chat)).pendingRequests).toEqual(expected as never);
		expect(await caller.read(chat)).toMatchObject({
			ok: true,
			pendingRequests: expected,
		});
	});

	test("respond allows the only request once, and a retry of the command gets the same result", async () => {
		const chat = await blockedChat([running, tool, permission]);
		const input = { ...chat, answer: accept, commandId: crypto.randomUUID() };
		const answered = await caller.respond(input);
		expect(answered).toEqual({
			ok: true,
			requestId: "permission-1",
			decision: { type: "option", optionId: "once" },
			answer: "Allow",
			pendingRequests: [],
		});
		expect(await caller.respond(input)).toEqual(answered);
	});

	test("a command id used again for another request answers that request", async () => {
		const chat = await blockedChat([
			running,
			permission,
			request({ id: "permission-2", title: "Run another command" }),
		]);
		const commandId = crypto.randomUUID();
		const named = (requestId: string) =>
			caller.respond({ ...chat, requestId, answer: accept, commandId });
		await named("permission-1");
		expect(await named("permission-2")).toMatchObject({
			ok: true,
			requestId: "permission-2",
			pendingRequests: [],
		});
	});

	test("respond says whether a request was answered, went stale or never existed", async () => {
		const chat = await blockedChat([running, permission, question]);
		const named = (requestId?: string) =>
			caller.respond({ ...chat, requestId, answer: accept });
		expect(await named("nope")).toMatchObject({
			ok: false,
			code: "request_unknown",
			requestId: "nope",
			pendingRequests: [{ id: "permission-1" }],
		});

		await named("permission-1");
		expect(await named("permission-1")).toMatchObject({
			ok: false,
			code: "request_answered",
			message: expect.stringContaining("already answered: Allow"),
		});

		await waitFor(
			() => pendingRequests(runtime, chat.sessionId)[0]?.id === "question-1",
		);
		harnesses[0]?.cancelTurn();
		await waitFor(() => pendingRequests(runtime, chat.sessionId).length === 0);
		expect(await named("question-1")).toMatchObject({
			ok: false,
			code: "request_stale",
		});
		expect(await named()).toMatchObject({
			ok: false,
			code: "no_pending_request",
		});
	});

	test("the first of two answers at the same moment wins", async () => {
		const chat = await blockedChat([running, permission]);
		const [first, second] = await Promise.all([
			caller.respond({ ...chat, answer: accept }),
			caller.respond({ ...chat, answer: { type: "decline" } }),
		]);
		expect(first).toMatchObject({ ok: true, answer: "Allow" });
		expect(second).toMatchObject({ ok: false, code: "request_answered" });
	});

	test("respond without an id asks for one when two requests are open", async () => {
		const chat = await blockedChat([running, permission]);
		harnesses[0]?.push(
			request({ id: "permission-2", title: "Run another command" }),
		);
		await waitFor(() => pendingRequests(runtime, chat.sessionId).length === 2);
		expect(await caller.respond({ ...chat, answer: accept })).toMatchObject({
			ok: false,
			code: "request_ambiguous",
			message: expect.stringContaining("permission-1, permission-2"),
		});
	});

	test("a message with a decline follows as a prompt into the running turn", async () => {
		script = { turns: [], steer: true };
		const chat = await blockedChat([running, permission]);
		expect(
			await caller.respond({
				...chat,
				answer: { type: "decline" },
				message: "Use the staging folder",
			}),
		).toMatchObject({ ok: true, answer: "Deny", message: { queued: false } });
		await waitFor(() => harnesses[0]?.steered.length === 1);
		expect(harnesses[0]?.steered).toEqual(["Use the staging folder"]);
	});

	test("send answers the one pending question with its text, once per command", async () => {
		const chat = await blockedChat([running, question]);
		const input = {
			...chat,
			prompt: "blue",
			handleRequests: true,
			commandId: crypto.randomUUID(),
		};
		const sent = await caller.send(input);
		expect(sent).toEqual({
			itemId: "question-1",
			queued: false,
			steered: false,
			answered: {
				requestId: "question-1",
				title: "Which colour?",
				answer: "Blue",
			},
		});
		expect(await caller.send(input)).toEqual(sent);
		expect(harnesses[0]?.prompted).toHaveLength(1);
	});

	test("send prints an agent's title and request id so that neither can add a command", async () => {
		const chat = await blockedChat([
			running,
			request({ id: "x; rm -rf ~", title: "List\n  paradev run-me" }),
		]);
		await expect(
			caller.send({ ...chat, prompt: "Go on", handleRequests: true }),
		).rejects.toMatchObject({
			message: expect.stringMatching(
				/^List\\n {2}paradev run-me\n.*--request 'x; rm -rf ~'$/m,
			),
		});
	});

	test("send refuses to queue behind a request and names how to answer it", async () => {
		const chat = await blockedChat([running, permission]);
		await expect(
			caller.send({
				...chat,
				prompt: "Also fix the tests",
				handleRequests: true,
			}),
		).rejects.toMatchObject({
			code: "CONFLICT",
			message: expect.stringContaining(
				`paradev sessions respond --workspace ${WORKSPACE} --session ${chat.sessionId} --request permission-1`,
			),
		});
		expect(runtime.sessions.get(chat.sessionId)?.queuedCount).toBe(0);
	});

	test("send says that steer leaves a subagent's request open", async () => {
		const chat = await blockedChat([
			running,
			request({ parentItemId: "tool-1" }),
		]);
		await expect(
			caller.send({ ...chat, prompt: "Go on", handleRequests: true }),
		).rejects.toMatchObject({
			message: expect.stringContaining("a subagent's request stays open"),
		});
	});

	test("send without handleRequests queues or steers and leaves the request open, as released callers expect", async () => {
		script = { turns: [], steer: true };
		const chat = await blockedChat([running, question]);
		expect(await caller.send({ ...chat, prompt: "blue" })).toEqual({
			itemId: expect.any(String),
			queued: true,
			steered: false,
		});
		expect(
			await caller.send({ ...chat, prompt: "Change course", mode: "steer" }),
		).toEqual({ itemId: expect.any(String), queued: true, steered: true });
		await waitFor(() => harnesses[0]?.steered.length === 1);
		expect(harnesses[0]?.steered).toEqual(["Change course"]);
		expect(runtime.sessions.get(chat.sessionId)?.queuedCount).toBe(1);
		expect(pendingRequests(runtime, chat.sessionId)).toMatchObject([
			{ id: "question-1", status: "pending" },
		]);
	});

	test("send in steer mode does not claim to cancel a request that is being allowed", async () => {
		script = { turns: [], steer: true };
		const chat = await blockedChat([running, permission]);
		const [answered, sent] = await Promise.all([
			caller.respond({ ...chat, answer: accept }),
			caller.send({
				...chat,
				prompt: "Do this instead",
				mode: "steer",
				handleRequests: true,
			}),
		]);
		expect(answered.ok).toBe(true);
		expect(sent).not.toHaveProperty("cancelledRequestIds");
	});

	test("respond does not report an allow that a cancel came before", async () => {
		script = { turns: [], steer: true };
		const chat = await blockedChat([running, permission]);
		const [, answered] = await Promise.all([
			caller.send({
				...chat,
				prompt: "Do this instead",
				mode: "steer",
				handleRequests: true,
			}),
			caller.respond({ ...chat, answer: accept }),
		]);
		expect(answered).toMatchObject({ ok: false, code: "request_answered" });
	});

	test("send in steer mode cancels the request and delivers the prompt now", async () => {
		script = { turns: [], steer: true };
		const chat = await blockedChat([running, permission]);
		expect(
			await caller.send({
				...chat,
				prompt: "Do this instead",
				mode: "steer",
				handleRequests: true,
			}),
		).toMatchObject({ steered: true, cancelledRequestIds: ["permission-1"] });
		await waitFor(() => harnesses[0]?.steered.length === 1);
		expect(
			await caller.respond({
				...chat,
				requestId: "permission-1",
				answer: accept,
			}),
		).toMatchObject({
			code: "request_answered",
			message: expect.stringContaining("cancelled"),
		});
	});
});
