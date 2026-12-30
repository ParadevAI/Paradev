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
		{
			terminalId: "terminal-2",
			workspaceId: WORKSPACE_ID,
			agentId: "claude",
			chatSessionId: "chat-2",
			lastEventType: "PermissionRequest",
		},
	],
	"sessions.get": () => ({
		pendingRequests: [
			{
				id: "permission-1",
				kind: "permission",
				status: "pending",
				blocking: true,
				title: "Run a command",
				tool: { name: "Bash", kind: "execute", title: "Clean", command: "ls" },
				detail: [],
				options: [
					{ id: "once", label: "Allow", kind: "allow_once" },
					{ id: "no", label: "Deny", kind: "reject_once" },
				],
				fields: [],
				requestedAtMs: 1,
			},
		],
	}),
});

function waitFor(session: string) {
	return waitAgentCommand.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: {} as never,
		options: {
			workspace: WORKSPACE_ID,
			local: true,
			session,
			until: "settled",
			timeout: 1,
		} as never,
		signal: new AbortController().signal,
	}) as Promise<{ data: unknown; message: string }>;
}

test("waits on a chat by its chat session id", async () => {
	const result = await waitFor("chat-1");

	expect(result.data).toEqual({
		sessionId: "chat-1",
		terminalId: "terminal-1",
		state: "idle",
		lastEventType: "Stop",
	});
});

test("a blocked chat shows its request and ends with the command that answers it", async () => {
	const { data, message } = await waitFor("chat-2");
	expect(data).toMatchObject({
		state: "blocked",
		pendingRequests: [{ id: "permission-1" }],
	});
	expect(message).toContain("command:\n    ls");
	const respond = `paradev sessions respond --local --workspace ${WORKSPACE_ID} --session chat-2 --request permission-1`;
	expect(message).toEndWith(
		`${respond} --allow\n    ${respond} --decline --message "WHY"`,
	);
});
