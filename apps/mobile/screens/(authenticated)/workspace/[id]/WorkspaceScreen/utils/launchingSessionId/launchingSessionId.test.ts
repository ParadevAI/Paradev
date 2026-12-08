import { expect, test } from "bun:test";
import { launchingSessionId } from "./launchingSessionId";

const launch = {
	sessionId: "chat",
	terminalId: "agent-terminal",
	prompt: "hi",
	startedAt: 1_000,
};
const at = (rows: string[], now = 1_000) =>
	launchingSessionId({
		launch,
		rows: rows.map((terminalId) => ({ terminalId })),
		failed: false,
		now,
		backstopMs: 50,
	});

test("the session id stays active while the box lists other rows, until its own row arrives", () => {
	expect(at([])).toBe("chat");
	expect(at(["setup-terminal"])).toBe("chat");
	expect(at(["setup-terminal", "chat"])).toBeNull();
});

test("launching ends when the box launches the agent in a terminal instead", () => {
	expect(at(["agent-terminal"])).toBeNull();
});

test("launching ends at the backstop when nothing is launched", () => {
	expect(at([], 1_049)).toBe("chat");
	expect(at([], 1_050)).toBeNull();
});
