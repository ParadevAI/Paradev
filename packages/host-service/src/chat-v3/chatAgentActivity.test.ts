import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionStatus } from "@superset/chat/protocol";
import { createChatRuntime } from "@superset/chat-runtime";
import { createBunChatDb } from "@superset/chat-runtime/testing";
import { sql } from "drizzle-orm";
import { TerminalAgentStore } from "../terminal-agents";
import type { HostServiceContext } from "../types";
import { readChatActivity } from "./chatAgentActivity";
import { createChatAgentBridge } from "./chatAgentBridge";

const chat = {
	sessionId: "session",
	terminalId: "pane",
	scopeId: "workspace",
	harness: "claude-acp",
	harnessSessionId: "agent",
	cwd: "/work",
};
const activity = { includeChatActivity: true };

const cleanup: (() => Promise<void>)[] = [];

function boot(dataDir: string) {
	const store = new TerminalAgentStore(undefined, (sessionId) =>
		readChatActivity(runtime.db, sessionId),
	);
	const bridge = createChatAgentBridge({
		terminalAgentStore: store,
		eventBus: { broadcastAgentBindingsChanged() {} },
	} as unknown as HostServiceContext);
	const runtime = createChatRuntime({
		dataDir,
		openDatabase: createBunChatDb,
		onSessionClosed: bridge.closed,
	});
	return { store, runtime, bridge };
}

async function restartAfter(
	status: SessionStatus,
	turn?: "failed" | "completed" | "interrupted",
	replay = false,
	metadata = false,
) {
	const dataDir = mkdtempSync(join(tmpdir(), "chat-activity-"));
	const { runtime } = boot(dataDir);
	const { sessionId, harness } = chat;
	runtime.journal.open({ ...chat, launchTerminalId: chat.terminalId });
	const session = (status: SessionStatus) =>
		runtime.journal.append(sessionId, {
			type: "session",
			session: { status, harness },
		});
	if (!replay && status !== "dead") {
		session("running");
		runtime.journal.append(sessionId, {
			type: "turn",
			turn: { id: "turn", status: "running", startedAtMs: 1 },
		});
	}
	if (turn)
		runtime.journal.append(sessionId, {
			type: "turn",
			turn: { id: "turn", status: turn, startedAtMs: 1 },
		});
	if (metadata) session("running");
	session(status);
	if (status === "idle") session(status);
	runtime.db.run(sql`UPDATE chat_journal SET ts = seq * 100`);
	await runtime.dispose();
	const restarted = boot(dataDir);
	cleanup.push(async () => {
		await restarted.runtime.dispose();
		rmSync(dataDir, { recursive: true, force: true });
	});
	return restarted;
}
afterEach(async () => {
	await Promise.all(cleanup.splice(0).map((dispose) => dispose()));
});

describe("chat activity across host restarts", () => {
	test.each([
		"completed",
		"failed",
	] as const)("restores a %s turn at the first idle timestamp only for status queries", async (turn) => {
		const { store, bridge } = await restartAfter("idle", turn);
		const expected = [
			{
				lastEventAt: 400,
				lastEventType: turn === "completed" ? "Stop" : "Failed",
				terminalId: chat.terminalId,
			},
		];
		expect(store.list()).toEqual([]);
		expect(store.listByWorkspace(chat.scopeId)).toEqual([]);
		expect(store.listByWorkspace(chat.scopeId, activity)).toMatchObject(
			expected,
		);
		expect(store.listByWorkspace("other", activity)).toEqual([]);
		expect(store.hasChat(chat.terminalId)).toBe(false);
		bridge.started(chat);
		expect(store.list()).toMatchObject(expected);
		expect(store.list(activity)).toHaveLength(1);
		bridge.stopped(chat.sessionId);
	});
	test.each([
		"running",
		"awaiting_input",
	] as const)("a seen %s chat needs review once when the host stops", async (status) => {
		const { store, bridge } = await restartAfter(status);
		const [restored] = store.list(activity);
		expect(restored?.lastEventType).toBe("Stop");
		expect(restored?.lastEventAt).toBeGreaterThan(300);
		bridge.closedMidTurn({
			...chat,
			interrupted: true,
			prompts: [],
			pausedPrompts: [],
		});
		expect(store.list(activity)[0]).toEqual(restored);
		expect(store.list()).toEqual([]);
	});

	test("cleanup after a crash keeps the first failure timestamp", async () => {
		const { runtime, store } = await restartAfter("idle", "completed");
		const append = (status: "running" | "dead") =>
			runtime.journal.append(chat.sessionId, {
				type: "session",
				session: { status, harness: chat.harness },
			});
		append("dead");
		append("running");
		append("dead");
		append("dead");
		runtime.db.run(sql`UPDATE chat_journal SET ts = seq * 100`);
		expect(store.list(activity)).toMatchObject([
			{ lastEventType: "Failed", lastEventAt: 800 },
		]);
	});

	test("closing a dormant session invalidates its activity", async () => {
		const { runtime, store } = await restartAfter("dead");
		expect(store.list(activity)).toMatchObject([
			{ lastEventType: "Failed", lastEventAt: 100 },
		]);
		const changes: string[] = [];
		store.on("change", (id) => changes.push(id));
		await runtime.commands.closeSession({
			sessionId: chat.sessionId,
			userClosed: true,
		});
		expect(changes).toEqual([chat.scopeId]);
		expect(store.list(activity)).toEqual([]);
	});

	test("only the latest settled result remains when an agent disconnects until the workspace closes", async () => {
		const { store, bridge } = await restartAfter("idle", "completed");
		bridge.started(chat);
		store.recordChatEvent({
			terminalId: chat.terminalId,
			workspaceId: chat.scopeId,
			agentId: "claude",
			chatSessionId: chat.sessionId,
			eventType: "Failed",
			occurredAt: 900,
		});
		store.endChat(chat.terminalId, true);
		expect(store.list()).toEqual([]);
		expect(store.list(activity)).toMatchObject([
			{ lastEventType: "Failed", lastEventAt: 900, activityOnly: true },
		]);
		bridge.scopeClosed("other");
		expect(store.list(activity)).toHaveLength(1);
		bridge.scopeClosed(chat.scopeId);
		expect(store.list(activity)).toEqual([]);
		bridge.stopped(chat.sessionId);
	});
	test("replaying a transcript does not create unread activity", async () => {
		const { store } = await restartAfter("idle", "completed", true);
		expect(store.list(activity)).toEqual([]);
	});

	test("running metadata after a usage limit preserves the failed turn", async () => {
		const { store } = await restartAfter("idle", "failed", false, true);
		expect(store.list(activity)).toMatchObject([
			{ lastEventType: "Failed", lastEventAt: 500 },
		]);
	});
	test("automatic recovery closes and reopens an unseen pane without reading it", async () => {
		const { store, runtime, bridge } = await restartAfter("idle", "completed");
		expect(store.list(activity)).toHaveLength(1);
		await runtime.commands.closeSession({ sessionId: chat.sessionId });
		expect(store.list(activity)).toEqual([]);
		runtime.sessions.markOpen(chat.sessionId);
		bridge.started({
			...chat,
			resume: { harnessSessionId: chat.harnessSessionId, quiet: true },
		});
		expect(store.list(activity)).toMatchObject([
			{ lastEventType: "Stop", lastEventAt: 400 },
		]);
		bridge.stopped(chat.sessionId);
	});
	test("paused work keeps its original result when recovery replaces the session and replays history", async () => {
		const { store, runtime, bridge } = await restartAfter("running");
		const at = store.list(activity)[0]?.lastEventAt;
		expect(at).toBeGreaterThan(300);
		await runtime.commands.closeSession({ sessionId: chat.sessionId });
		const next = { ...chat, sessionId: "reopened" };
		runtime.journal.open({ ...next, launchTerminalId: chat.terminalId });
		bridge.started({
			...next,
			resume: { harnessSessionId: chat.harnessSessionId },
		});
		expect(store.list()).toMatchObject([
			{ chatSessionId: next.sessionId, lastEventType: "Stop", lastEventAt: at },
		]);
		runtime.journal.append(next.sessionId, {
			type: "turn",
			turn: { id: "replay", status: "completed", startedAtMs: 1 },
		});
		runtime.journal.append(next.sessionId, {
			type: "session",
			session: {
				status: "idle",
				harness: chat.harness,
				harnessSessionId: chat.harnessSessionId,
			},
		});
		expect(readChatActivity(runtime.db)).toMatchObject([
			{ chatSessionId: next.sessionId, lastEventAt: at },
		]);
		bridge.stopped(next.sessionId);
	});
	test("a deliberate close does not seed the next session", async () => {
		const { runtime } = await restartAfter("idle", "failed");
		await runtime.commands.closeSession({
			sessionId: chat.sessionId,
			userClosed: true,
		});
		runtime.journal.open({
			...chat,
			sessionId: "other",
			launchTerminalId: chat.terminalId,
		});
		expect(readChatActivity(runtime.db)).toEqual([]);
	});
	test("closing a workspace before the first read excludes its saved activity", async () => {
		const { bridge, store } = await restartAfter("idle", "completed");
		bridge.scopeClosed(chat.scopeId);
		expect(store.list(activity)).toEqual([]);
	});

	test("an unstarted replacement cannot hide the original chat on first read", async () => {
		const { bridge, store, runtime } = await restartAfter("idle", "completed");
		const replacement = { ...chat, sessionId: "replacement" };
		runtime.journal.open({ ...replacement, launchTerminalId: chat.terminalId });
		bridge.started({
			...replacement,
			resume: { harnessSessionId: chat.harnessSessionId },
		});
		bridge.stopped(replacement.sessionId);
		runtime.journal.discard(replacement.sessionId);
		expect(store.list(activity)).toMatchObject([
			{ chatSessionId: chat.sessionId, lastEventAt: 400 },
		]);
	});

	test.each([
		["completed", "Stop", 800],
		["failed", "Failed", 900],
		["interrupted", undefined, undefined],
	] as const)("a goal that went idle earlier settles on its final turn (%s)", async (status, expected, lastEventAt) => {
		const { runtime, store } = await restartAfter("idle", "completed");
		const session = (status: "active" | "complete") =>
			runtime.journal.append(chat.sessionId, {
				type: "session",
				session: {
					harness: chat.harness,
					status: "idle",
					goal: { objective: "ship it", status, actions: ["pause", "clear"] },
				},
			});
		runtime.journal.append(chat.sessionId, {
			type: "session",
			session: { status: "running", harness: chat.harness },
		});
		session("active");
		if (status !== "completed")
			runtime.journal.append(chat.sessionId, {
				type: "turn",
				turn: { id: "last", status, startedAtMs: 1 },
			});
		session("complete");
		session("complete");
		runtime.db.run(sql`UPDATE chat_journal SET ts = seq * 100`);
		if (expected) {
			expect(store.list(activity)).toMatchObject([
				{ lastEventAt, lastEventType: expected },
			]);
		} else {
			expect(store.list(activity)).toEqual([]);
		}
	});

	test("a user interruption stays quiet", async () => {
		const { store } = await restartAfter("idle", "interrupted");
		expect(store.list(activity)).toEqual([]);
	});
	test.each([
		true,
		false,
	])("a failed launch keeps the prior chat (live = %s)", async (live) => {
		const { store, bridge } = await restartAfter("idle", "completed");
		if (live) bridge.started(chat);
		const replacement = {
			...chat,
			sessionId: "replacement",
			harnessSessionId: "other",
		};
		bridge.started(replacement);
		expect(store.list(activity)).toMatchObject([
			{ lastEventType: "Attached", chatSessionId: "replacement" },
		]);
		bridge.stopped(replacement.sessionId);
		expect(store.list(activity)).toMatchObject([
			{ chatSessionId: chat.sessionId, lastEventAt: 400 },
		]);
		if (live) bridge.stopped(chat.sessionId);
	});
	test("a different paused chat in a reused pane replaces the saved result", async () => {
		const { store, bridge } = await restartAfter("idle", "completed");
		const replacement = {
			...chat,
			sessionId: "replacement",
			harnessSessionId: "other",
		};
		bridge.closedMidTurn({
			...replacement,
			interrupted: true,
			prompts: [],
			pausedPrompts: [],
		});
		expect(store.list(activity)).toMatchObject([
			{ chatSessionId: replacement.sessionId, lastEventType: "Stop" },
		]);
	});
});
