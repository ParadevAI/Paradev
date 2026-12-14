import { expect, test } from "bun:test";
import type { OutboxEntry } from "@superset/chat/core";
import { outboxTiming, sendGateTiming } from "./outboxTiming";

const entry = (patch: Partial<OutboxEntry>): OutboxEntry => ({
	commandId: "cmd-00000000",
	clientId: "abcdef1234567890",
	content: [{ type: "text", text: "secret prompt" }],
	state: "queued",
	attempts: 0,
	lastError: null,
	...patch,
});

test("an outbox line names each prompt by its short id and state, never its text", () => {
	const line = outboxTiming([
		entry({ state: "inflight", attempts: 1 }),
		entry({
			clientId: "99999999zzzz",
			state: "failed",
			attempts: 2,
			lastError: "Session s1 is not running",
		}),
	]);
	expect(line).toBe(
		"abcdef12:inflight/1,99999999:failed/2:Session s1 is not running",
	);
	expect(line).not.toContain("secret");
	expect(outboxTiming([])).toBe("-");
});

test("a send-gate line shows what can hold a prompt back", () => {
	expect(
		sendGateTiming({
			sessionId: "0123456789",
			connection: "open",
			status: "ready",
			hostReady: false,
			held: true,
			pending: 1,
		}),
	).toBe(
		"session=01234567 conn=open status=ready hostReady=false held=true pending=1",
	);
});
