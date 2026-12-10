import { describe, expect, test } from "bun:test";
import { resumeChat } from "./resumeChat";

describe("resumeChat", () => {
	test("closes the old chat, then replaces it with a resumed one", async () => {
		const calls: unknown[] = [];
		const { sessionId } = await resumeChat({
			transport: {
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

	test("a host that resumes into a new chat closes the old one and keeps its notice", async () => {
		const closed: unknown[] = [];
		const resumed = await resumeChat({
			transport: {
				closeSession: async (input) => {
					closed.push(input);
					return undefined as never;
				},
				createSession: () => Promise.reject(new Error("created")),
			},
			workspaceId: "workspace-1",
			chat: {
				sessionId: "old-session",
				harness: "claude-acp",
				harnessSessionId: "native-1",
			},
			commandId: "command-1",
			resumeInPlace: async () => ({
				sessionId: "new-session",
				notice: "resumed on the default account",
			}),
		});
		expect(resumed).toEqual({
			sessionId: "new-session",
			notice: "resumed on the default account",
		});
		expect(closed).toEqual([{ sessionId: "old-session" }]);
	});

	test("a resume that keeps the id closes nothing", async () => {
		const closed: unknown[] = [];
		const resumed = await resumeChat({
			transport: {
				closeSession: async (input) => {
					closed.push(input);
					return undefined as never;
				},
				createSession: () => Promise.reject(new Error("created")),
			},
			workspaceId: "workspace-1",
			chat: {
				sessionId: "old-session",
				harness: "claude-acp",
				harnessSessionId: "native-1",
			},
			commandId: "command-1",
			resumeInPlace: async () => ({ sessionId: "old-session" }),
		});
		expect(resumed).toEqual({ sessionId: "old-session" });
		expect(closed).toEqual([]);
	});
});
