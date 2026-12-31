import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

const questions = mock((_input: Record<string, unknown>) => ({
	questions: [],
}));
withLocalHostService("org-1", { "sessions.questions": questions });
const keys = ["SUPERSET_WORKSPACE_ID", "SUPERSET_TERMINAL_ID"] as const;
const saved = keys.map((key) => process.env[key]);

beforeEach(() => {
	process.env.SUPERSET_WORKSPACE_ID = "workspace";
	process.env.SUPERSET_TERMINAL_ID = "terminal";
});
afterEach(() => {
	keys.forEach((key, index) => {
		if (saved[index] === undefined) delete process.env[key];
		else process.env[key] = saved[index];
	});
});

test("withdraws only the requested question in the calling chat", async () => {
	await command.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: {} as never,
		options: { withdraw: "elicitation:123" },
		signal: new AbortController().signal,
	});
	expect(questions).toHaveBeenCalledWith({
		workspaceId: "workspace",
		terminalId: "terminal",
		withdraw: "elicitation:123",
	});
});
