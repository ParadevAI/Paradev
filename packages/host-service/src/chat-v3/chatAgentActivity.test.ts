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
	const store = new TerminalAgentStore(undefined, () =>
		readChatActivity(runtime.db),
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

	test("replaying a transcript does not create unread activity", async () => {
		const { store } = await restartAfter("idle", "completed", true);
		expect(store.list(activity)).toEqual([]);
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
