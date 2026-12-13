import { describe, expect, mock, test } from "bun:test";
import type { Envelope, SessionStatus } from "@superset/chat/protocol";
import type { LiveSession } from "@superset/chat-runtime";
import type { HostDb } from "../db";
import type { ApiClient } from "../types";
import { createChatV3Observer, recoverableFailedResume } from "./mount";
import type { ClosedChat } from "./resumeAfterUpdate";

const ORIGINAL_CHAT: ClosedChat = {
	sessionId: "chat-orig",
	scopeId: "workspace-1",
	harness: "claude-acp",
	harnessSessionId: "agent-1",
	terminalId: "terminal-1",
	interrupted: true,
	prompts: [[{ type: "text", text: "queued" }]],
	pausedPrompts: [],
};

function setupObserver() {
	const pendingResumes = new Map<string, ClosedChat>();
	let resuming: ClosedChat | null = null;
	const failed: { chat: ClosedChat; newSessionId: string }[] = [];
	const recordClosed = mock(() => 0);
	const recordSoon = mock(() => {});
	const observer = createChatV3Observer({
		db: {} as HostDb,
		api: undefined as unknown as ApiClient,
		pendingResumes,
		currentResuming: () => resuming,
		onPendingFailed: (chat, newSessionId) => failed.push({ chat, newSessionId }),
		recordClosed,
		recordSoon,
	});

	let seq = 0;
	const liveSession = {} as LiveSession;
	const emitSession = (sessionId: string, status: SessionStatus) =>
		observer.published(
			{
				v: 1,
				sessionId,
				ts: 0,
				cursor: { epoch: "e", seq: seq++ },
				event: {
					type: "session",
					session: { status, harness: "claude-acp" },
				},
			} as Envelope,
			liveSession,
		);

	const startSession = (sessionId: string) =>
		observer.started({
			sessionId,
			scopeId: "workspace-1",
			harness: "claude-acp",
			cwd: "/work",
		});

	return {
		observer,
		pendingResumes,
		setResuming: (chat: ClosedChat | null) => {
			resuming = chat;
		},
		failed,
		recordClosed,
		recordSoon,
		startSession,
		emitSession,
	};
}

describe("createChatV3Observer pending resume tracking", () => {
	test("registers on started, clears & persists on ready, and ignores later dead/stopped", () => {
		const ctx = setupObserver();
		ctx.setResuming(ORIGINAL_CHAT);
		ctx.startSession("chat-resumed");
		ctx.setResuming(null);

		expect(ctx.pendingResumes.get("chat-resumed")).toEqual(ORIGINAL_CHAT);

		ctx.emitSession("chat-resumed", "starting");
		expect(ctx.pendingResumes.has("chat-resumed")).toBe(true);
		expect(ctx.recordClosed).not.toHaveBeenCalled();

		ctx.emitSession("chat-resumed", "idle");
		expect(ctx.pendingResumes.has("chat-resumed")).toBe(false);
		expect(ctx.recordClosed).toHaveBeenCalledTimes(1);
		expect(ctx.failed).toEqual([]);

		// Later dead/stopped after the agent already started must not re-offer original chat.
		ctx.emitSession("chat-resumed", "dead");
		ctx.observer.stopped("chat-resumed");
		expect(ctx.failed).toEqual([]);
	});

	test("moves original chat to failed once when startup fails with dead status", () => {
		const ctx = setupObserver();
		ctx.setResuming(ORIGINAL_CHAT);
		ctx.startSession("chat-resumed");
		ctx.setResuming(null);

		ctx.emitSession("chat-resumed", "starting");
		ctx.emitSession("chat-resumed", "dead");

		expect(ctx.pendingResumes.has("chat-resumed")).toBe(false);
		expect(ctx.failed).toEqual([
			{ chat: ORIGINAL_CHAT, newSessionId: "chat-resumed" },
		]);
		expect(ctx.recordClosed).toHaveBeenCalledTimes(1);

		// Disposing the dead session later must not duplicate onPendingFailed.
		ctx.observer.stopped("chat-resumed");
		expect(ctx.failed).toHaveLength(1);
	});

	test("moves original chat to failed when session stops before becoming ready", () => {
		const ctx = setupObserver();
		ctx.setResuming(ORIGINAL_CHAT);
		ctx.startSession("chat-resumed");
		ctx.setResuming(null);

		ctx.observer.stopped("chat-resumed");

		expect(ctx.pendingResumes.has("chat-resumed")).toBe(false);
		expect(ctx.failed).toEqual([
			{ chat: ORIGINAL_CHAT, newSessionId: "chat-resumed" },
		]);
		expect(ctx.recordClosed).toHaveBeenCalledTimes(1);
	});
});

describe("recoverableFailedResume", () => {
	test("points recovery at the new open session row once the original is retired", () => {
		const rows = new Map([
			["chat-orig", { closedAt: 10 }],
			["chat-resumed", { closedAt: null }],
		]);
		expect(
			recoverableFailedResume(rows, ORIGINAL_CHAT, "chat-resumed"),
		).toEqual({ ...ORIGINAL_CHAT, sessionId: "chat-resumed" });
	});

	test("keeps original chat id when replacement did not retire it", () => {
		const rows = new Map([["chat-orig", { closedAt: null }]]);
		expect(
			recoverableFailedResume(rows, ORIGINAL_CHAT, "chat-resumed"),
		).toEqual(ORIGINAL_CHAT);
	});
});
