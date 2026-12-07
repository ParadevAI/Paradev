import { expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { createHostClient } from "../../links";
import { agentsRead } from "./read";
import { agentsWait } from "./wait";

const WORKSPACE_ID = "00000000-0000-4000-8000-000000000001";

const host = createHostClient(async (procedure) =>
	procedure === "terminalAgents.transcript"
		? { text: "[user] hi\n[agent] done" }
		: [
				{
					terminalId: "terminal-1",
					workspaceId: WORKSPACE_ID,
					agentId: "claude",
					chatSessionId: "chat-1",
					lastEventType: "Stop",
					lastEventAt: 1,
				},
			],
);
const ctx = { workspaceHost: async () => host } as unknown as ToolContext;

test("agents_read returns the agent's transcript", async () => {
	expect(
		await agentsRead.run(
			{ workspaceId: WORKSPACE_ID, terminalId: "terminal-1" },
			ctx,
		),
	).toMatchObject({ text: "[user] hi\n[agent] done" });
});

test("agents_wait waits on a chat by its session id", async () => {
	const input = agentsWait.input.parse({
		workspaceId: WORKSPACE_ID,
		sessionId: "chat-1",
		timeoutSeconds: 1,
	});
	expect(await agentsWait.run(input, ctx)).toEqual({
		sessionId: "chat-1",
		terminalId: "terminal-1",
		state: "idle",
		lastEventType: "Stop",
	});
});
