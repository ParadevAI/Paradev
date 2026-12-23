import { afterEach, expect, test } from "bun:test";
import { createHostClient, type ToolContext } from "@superset/tools";
import { terminalsRead } from "@superset/tools/operations/terminals/read";
import {
	HostServiceError,
	HostServiceUnreachableError,
} from "../../host-service-client";

let bindings: Array<{ terminalId: string; chatSessionId?: string }> = [];
let reachable = true;
let called: string[] = [];

const host = createHostClient(async (procedure) => {
	called.push(procedure);
	if (!reachable) {
		throw new HostServiceUnreachableError(
			`host host-1 could not be reached for ${procedure}`,
		);
	}
	if (procedure === "terminal.snapshot") {
		throw new HostServiceError(
			"host host-1 returned 404 for terminal.snapshot: Terminal session is not active",
			"NOT_FOUND",
		);
	}
	if (procedure === "terminalAgents.listByWorkspace") return bindings;
	return {
		ok: true,
		envelopes: [
			{
				event: {
					type: "item",
					item: { kind: "agent_message", text: "done" },
				},
			},
		],
	};
});
const ctx = { workspaceHost: async () => host } as unknown as ToolContext;
const input = {
	hostId: "host-1",
	workspaceId: "00000000-0000-4000-8000-000000000001",
	terminalId: "terminal-1",
};

afterEach(() => {
	bindings = [];
	reachable = true;
	called = [];
});

test("reads a chat agent's messages when its terminal has no screen", async () => {
	bindings = [{ terminalId: "terminal-1", chatSessionId: "chat-1" }];
	expect(await terminalsRead.run(input, ctx)).toEqual({
		terminalId: "terminal-1",
		chatSessionId: "chat-1",
		text: "[agent] done",
	});
});

test("keeps the snapshot error for a terminal that is not a chat", async () => {
	await expect(terminalsRead.run(input, ctx)).rejects.toThrow(/not active/);
});

test("keeps the unreachable error when the host did not answer", async () => {
	reachable = false;
	await expect(terminalsRead.run(input, ctx)).rejects.toThrow(
		/could not be reached for terminal.snapshot/,
	);
	expect(called).toEqual(["terminal.snapshot"]);
});
