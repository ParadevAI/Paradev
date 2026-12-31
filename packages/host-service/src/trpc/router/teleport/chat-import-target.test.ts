import { expect, test } from "bun:test";
import { createTestRuntime } from "@superset/chat-runtime/testing";
import { assertChatImportTarget } from "./chat-import-target";

test("only the unchanged idle source can move between local workspaces", async () => {
	const chat = createTestRuntime();
	try {
		const agent = { harness: "claude-acp", harnessSessionId: "h" };
		chat.journal.importSession({
			session: { ...agent, sessionId: "chat", scopeId: "source", lastSeq: 1 },
			events: [],
		});
		const cursor = chat.journal.cursor("chat");
		const input = {
			workspaceId: "destination",
			chatSessionId: "chat",
			session: { ...agent, epoch: cursor.epoch, lastSeq: cursor.seq },
		};
		expect(assertChatImportTarget(chat, input)).toBe(true);
		expect(() =>
			assertChatImportTarget(chat, { ...input, workspaceId: "source" }),
		).toThrow("already open");
		chat.journal.append("chat", {
			type: "session",
			session: { status: "idle", harness: agent.harness },
		});
		expect(() => assertChatImportTarget(chat, input)).toThrow("already open");
		await chat.commands.closeSession({ sessionId: "chat" });
		expect(() => assertChatImportTarget(chat, input)).toThrow("changed");
		expect(
			assertChatImportTarget(chat, {
				...input,
				session: { ...input.session, epoch: "other" },
			}),
		).toBe(false);
	} finally {
		await chat.dispose();
	}
});
