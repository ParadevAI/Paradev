import { afterEach, describe, expect, test } from "bun:test";
import {
	HostProcedureError,
	withLocalHostService,
} from "../../../lib/host/test-helpers";
import readTerminalCommand from "./command";

const WORKSPACE_ID = "00000000-0000-4000-8000-000000000001";
let bindings: Array<Record<string, unknown>> = [];
let snapshotError = new HostProcedureError(
	"NOT_FOUND",
	"Terminal session is not active",
);
let bindingsFail = false;

withLocalHostService("org-1", {
	"workspace.list": () => [{ id: WORKSPACE_ID }],
	"terminal.snapshot": () => {
		throw snapshotError;
	},
	"terminalAgents.listByWorkspace": () => {
		if (bindingsFail) throw new Error("relay timed out");
		return bindings;
	},
	"sessions.read": () => ({
		ok: true,
		envelopes: [
			{
				event: {
					type: "item",
					item: {
						kind: "user_message",
						content: [{ type: "text", text: "hi" }],
					},
				},
			},
			{
				event: {
					type: "item",
					item: { id: "a1", kind: "agent_message", text: "o" },
				},
			},
			{
				event: {
					type: "item",
					item: { id: "a1", kind: "agent_message", text: "one" },
				},
			},
			{ event: { type: "item", item: { kind: "agent_message", text: "two" } } },
		],
		nextBefore: null,
	}),
});

function invoke(maxLines?: number) {
	return readTerminalCommand.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: {} as never,
		options: {
			workspace: WORKSPACE_ID,
			local: true,
			terminal: "terminal-1",
			maxLines,
		} as never,
		signal: new AbortController().signal,
	});
}

afterEach(() => {
	bindings = [];
	bindingsFail = false;
	snapshotError = new HostProcedureError(
		"NOT_FOUND",
		"Terminal session is not active",
	);
});

describe("terminals read", () => {
	test("reads a chat agent's messages when the terminal has no screen", async () => {
		bindings = [{ terminalId: "terminal-1", chatSessionId: "chat-1" }];

		const result = (await invoke(2)) as { data: unknown };

		expect(result.data).toEqual({
			terminalId: "terminal-1",
			chatSessionId: "chat-1",
			text: "[agent] one\n[agent] two",
		});
	});

	test("keeps the snapshot error for a terminal that is not a chat", async () => {
		await expect(invoke()).rejects.toThrow(/not active/);
	});

	test("keeps the snapshot error when the chat lookup fails", async () => {
		bindingsFail = true;
		await expect(invoke()).rejects.toThrow(/not active/);
	});

	test("does not look for a chat when the snapshot failed for another reason", async () => {
		bindings = [{ terminalId: "terminal-1", chatSessionId: "chat-1" }];
		snapshotError = new HostProcedureError(
			"SERVICE_UNAVAILABLE",
			"daemon unavailable",
		);
		await expect(invoke()).rejects.toThrow(/daemon unavailable/);
	});
});
