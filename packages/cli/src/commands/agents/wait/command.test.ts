import { expect, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import waitAgentCommand from "./command";

const WORKSPACE_ID = "00000000-0000-4000-8000-000000000001";

withLocalHostService("org-1", {
	"workspace.list": () => [{ id: WORKSPACE_ID }],
	"terminalAgents.listByWorkspace": () => [
		{
			terminalId: "terminal-1",
			workspaceId: WORKSPACE_ID,
			agentId: "claude",
			chatSessionId: "chat-1",
			lastEventType: "Stop",
		},
	],
});

test("waits on a chat by its chat session id", async () => {
	const result = (await waitAgentCommand.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: {} as never,
		options: {
			workspace: WORKSPACE_ID,
			local: true,
			session: "chat-1",
			until: "settled",
			timeout: 1,
		} as never,
		signal: new AbortController().signal,
	})) as { data: unknown };

	expect(result.data).toEqual({
		sessionId: "chat-1",
		terminalId: "terminal-1",
		state: "idle",
		lastEventType: "Stop",
	});
});
