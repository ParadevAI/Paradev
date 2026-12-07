import { afterEach, describe, expect, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import readAgentCommand from "./command";

const WORKSPACE_ID = "00000000-0000-4000-8000-000000000001";
let bindings: Array<Record<string, unknown>> = [];

withLocalHostService("org-1", {
	"workspace.list": () => [{ id: WORKSPACE_ID }],
	"terminalAgents.transcript": () => null,
	"terminalAgents.listByWorkspace": () => bindings,
	"sessions.read": () => ({
		ok: true,
		envelopes: [
			{
				event: { type: "item", item: { kind: "agent_message", text: "done" } },
			},
		],
		nextBefore: null,
	}),
});

function invoke() {
	return readAgentCommand.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: {} as never,
		options: {
			workspace: WORKSPACE_ID,
			local: true,
			terminal: "terminal-1",
		} as never,
		signal: new AbortController().signal,
	});
}

afterEach(() => {
	bindings = [];
});

describe("agents read", () => {
	test("reads a chat agent's messages when it keeps no transcript", async () => {
		bindings = [{ terminalId: "terminal-1", chatSessionId: "chat-1" }];
		const result = (await invoke()) as { message: string };
		expect(result.message).toBe("[agent] done");
	});

	test("reports no transcript for a terminal that is not a chat", async () => {
		await expect(invoke()).rejects.toThrow("No transcript for that terminal");
	});
});
