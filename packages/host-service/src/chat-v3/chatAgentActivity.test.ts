import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createChatRuntime,
	DEFAULT_MIGRATIONS_FOLDER,
} from "@superset/chat-runtime";
import { createBunChatDb } from "@superset/chat-runtime/testing";
import { sql } from "drizzle-orm";
import { TerminalAgentStore } from "../terminal-agents";
import type { HostServiceContext } from "../types";
import { ChatAgentActivity } from "./chatAgentActivity";
import { createChatAgentBridge } from "./chatAgentBridge";

const chat = {
	sessionId: "session",
	terminalId: "pane",
	scopeId: "workspace",
	harness: "claude-acp",
	harnessSessionId: "agent",
	cwd: "/work",
};

const cleanup: (() => Promise<void>)[] = [];

function startHost(dataDir: string) {
	const runtime = createChatRuntime({ dataDir, openDatabase: createBunChatDb });
	const store = new TerminalAgentStore(
		undefined,
		new ChatAgentActivity(() => runtime.db),
	);
	const bridge = createChatAgentBridge({
		terminalAgentStore: store,
		eventBus: { broadcastAgentBindingsChanged() {} },
	} as unknown as HostServiceContext);
	return { store, bridge, runtime };
}

async function restartAfter(eventType: string) {
	const dataDir = mkdtempSync(join(tmpdir(), "chat-activity-"));
	const { store, runtime } = startHost(dataDir);
	runtime.journal.open({ ...chat, launchTerminalId: chat.terminalId });
	store.recordChatEvent({
		terminalId: chat.terminalId,
		workspaceId: chat.scopeId,
		agentId: "claude",
		chatSessionId: chat.sessionId,
		agentSessionId: chat.harnessSessionId,
		eventType,
		occurredAt: 123,
	});
	await runtime.dispose();
	const restarted = startHost(dataDir);
	cleanup.push(async () => {
		await restarted.runtime.dispose();
		rmSync(dataDir, { recursive: true, force: true });
	});
	return restarted;
}

afterAll(async () => {
	await Promise.all(cleanup.map((dispose) => dispose()));
});

describe("chat activity across host restarts", () => {
	test.each([
		"Stop",
		"Failed",
	])("keeps the original %s timestamp through idle reattachment", async (eventType) => {
		const { store, bridge } = await restartAfter(eventType);
		const expected = [
			{
				lastEventAt: 123,
				lastEventType: eventType,
				terminalId: chat.terminalId,
			},
		];
		expect(store.listByWorkspace(chat.scopeId)).toMatchObject(expected);
		expect(store.hasChat(chat.terminalId)).toBe(false);
		expect(store.listByWorkspace("other")).toEqual([]);
		bridge.started(chat);
		expect(store.list()).toMatchObject(expected);
		bridge.stopped(chat.sessionId);
	});

	test.each([
		"Start",
		"PermissionRequest",
	])("an interrupted %s needs review until new live activity replaces it", async (eventType) => {
		const { store, bridge } = await restartAfter(eventType);
		bridge.closedMidTurn({
			...chat,
			interrupted: true,
			prompts: [],
			pausedPrompts: [],
		});
		expect(store.list()).toMatchObject([
			{ lastEventType: "Stop", lastEventAt: 123 },
		]);
		store.recordChatEvent({
			terminalId: chat.terminalId,
			workspaceId: chat.scopeId,
			agentId: "claude",
			chatSessionId: chat.sessionId,
			eventType: "PermissionRequest",
			occurredAt: 456,
		});
		expect(store.listByWorkspace(chat.scopeId)).toMatchObject([
			{ lastEventType: "PermissionRequest", lastEventAt: 456 },
		]);
	});

	test("closing a restored chat removes it from the sidebar", async () => {
		const { store, runtime } = await restartAfter("Failed");
		await runtime.commands.closeSession({
			sessionId: chat.sessionId,
			userClosed: true,
		});
		expect(store.list()).toEqual([]);
	});

	test("a failed replacement puts back the original read timestamp", async () => {
		const { store, bridge, runtime } = await restartAfter("Stop");
		bridge.started(chat);
		const replacement = { ...chat, sessionId: "replacement" };
		runtime.journal.open(replacement);
		bridge.started(replacement);
		bridge.stopped(replacement.sessionId);
		expect(store.list()).toMatchObject([
			{
				chatSessionId: chat.sessionId,
				lastEventType: "Stop",
				lastEventAt: 123,
			},
		]);
		bridge.stopped(chat.sessionId);
	});

	test("another chat in the pane does not inherit the previous failure", async () => {
		const { store, bridge, runtime } = await restartAfter("Failed");
		const next = { ...chat, sessionId: "new", harnessSessionId: "other" };
		runtime.journal.open(next);
		bridge.started(next);
		expect(store.list()).toMatchObject([
			{ lastEventType: "Attached", chatSessionId: "new" },
		]);
		bridge.stopped(next.sessionId);
		expect(store.list()).toEqual([]);
	});
});

test("the first upgrade recovers the latest turn time only for open chats", async () => {
	const dataDir = mkdtempSync(join(tmpdir(), "chat-upgrade-"));
	const { runtime, store } = startHost(dataDir);
	try {
		for (const id of ["completed", "failed", "closed", "canceled"]) {
			runtime.journal.open({ ...chat, sessionId: id, launchTerminalId: id });
			runtime.journal.append(id, {
				type: "turn",
				turn: { id: "old", status: "failed", startedAtMs: 1 },
			});
			runtime.journal.append(id, {
				type: "turn",
				turn: {
					id: "latest",
					status:
						id === "failed"
							? "failed"
							: id === "canceled"
								? "interrupted"
								: "completed",
					startedAtMs: 2,
				},
			});
			runtime.journal.append(id, {
				type: "session",
				session: { status: "idle", harness: chat.harness },
			});
		}
		runtime.sessions.markClosed("closed");
		runtime.db.run(sql`UPDATE chat_journal SET ts = seq * 100`);
		runtime.db.run(
			sql.raw(
				readFileSync(
					join(
						DEFAULT_MIGRATIONS_FOLDER,
						"0008_restore_open_chat_activity.sql",
					),
					"utf8",
				),
			),
		);
		expect(
			store.list().sort((a, b) => a.terminalId.localeCompare(b.terminalId)),
		).toMatchObject([
			{ terminalId: "completed", lastEventType: "Stop", lastEventAt: 200 },
			{ terminalId: "failed", lastEventType: "Failed", lastEventAt: 200 },
		]);
	} finally {
		await runtime.dispose();
		rmSync(dataDir, { recursive: true, force: true });
	}
});
