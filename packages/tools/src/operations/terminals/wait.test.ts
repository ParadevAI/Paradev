import { expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { createHostClient } from "../../links";
import { terminalsWait } from "./wait";

const host = createHostClient(async (procedure) =>
	procedure === "terminal.list"
		? { sessions: [{ terminalId: "terminal-1" }] }
		: { terminalId: "terminal-1", text: "$ bun dev\nlistening on :3000" },
);
const ctx = { workspaceHost: async () => host } as unknown as ToolContext;
const input = {
	workspaceId: "00000000-0000-4000-8000-000000000001",
	terminalId: "terminal-1",
	match: "listening on :\\d+",
};

test("returns the text the pattern matched", async () => {
	expect(
		await terminalsWait.run(terminalsWait.input.parse(input), ctx),
	).toEqual({ terminalId: "terminal-1", matched: "listening on :3000" });
});

test("refuses a timeout past the MCP request limit", () => {
	expect(
		terminalsWait.input.safeParse({ ...input, timeoutSeconds: 900 }).success,
	).toBe(false);
});
