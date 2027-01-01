import { describe, expect, test } from "bun:test";
import { resumeChat } from "./resumeChat";

const STOPPED = { live: false, session: null, cursor: null };

describe("resumeChat", () => {
	test("a chat that was started elsewhere since the list loaded is opened, not stopped", async () => {
		const stop = () => Promise.reject(new Error("stopped a running chat"));
		const sessionId = await resumeChat({
			transport: {
				getSession: async () => ({ ...STOPPED, live: true }),
				closeSession: stop,
				createSession: stop,
			},
			workspaceId: "workspace-1",
			chat: {
				sessionId: "running-session",
				harness: "claude-acp",
				harnessSessionId: "native-1",
			},
			commandId: "command-1",
		});
		expect(sessionId).toBe("running-session");
	});

	test("closes the old chat, then replaces it with a resumed one", async () => {
		const calls: unknown[] = [];
		const sessionId = await resumeChat({
			transport: {
				getSession: async () => STOPPED,
				closeSession: async (input) => {
					calls.push(["close", input]);
					throw new Error("already closed");
				},
				createSession: async (input) => {
					calls.push(["create", input]);
					return { sessionId: "new-session" } as never;
				},
			},
			workspaceId: "workspace-1",
			chat: {
				sessionId: "old-session",
				harness: "claude-acp",
				harnessSessionId: "native-1",
			},
			commandId: "command-1",
		});
		expect(sessionId).toBe("new-session");
		expect(calls).toEqual([
			["close", { sessionId: "old-session" }],
			[
				"create",
				{
					commandId: "command-1",
					workspaceId: "workspace-1",
					harness: "claude-acp",
					resume: {
						harnessSessionId: "native-1",
						replacesSessionId: "old-session",
					},
				},
			],
		]);
	});

	test("a chat only the agent's history knows replaces nothing and keeps its agent config", async () => {
		const created: unknown[] = [];
		await resumeChat({
			transport: {
				getSession: () => Promise.reject(new Error("nothing to look up")),
				closeSession: () => Promise.reject(new Error("nothing to close")),
				createSession: async (input) => {
					created.push(input);
					return { sessionId: "new-session" } as never;
				},
			},
			workspaceId: "workspace-1",
			chat: {
				sessionId: null,
				harness: "claude-acp",
				harnessSessionId: "native-1",
				agentConfigId: "claude-work",
			},
			commandId: "command-1",
		});
		expect(created).toEqual([
			{
				commandId: "command-1",
				workspaceId: "workspace-1",
				harness: "claude-acp",
				agentConfigId: "claude-work",
				resume: { harnessSessionId: "native-1" },
			},
		]);
	});
});
