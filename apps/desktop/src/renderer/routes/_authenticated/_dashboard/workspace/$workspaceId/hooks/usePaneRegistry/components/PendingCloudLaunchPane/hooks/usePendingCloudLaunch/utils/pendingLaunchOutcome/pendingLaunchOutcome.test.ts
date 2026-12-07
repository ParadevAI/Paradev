import { describe, expect, it } from "bun:test";
import { pendingLaunchOutcome } from "./pendingLaunchOutcome";

const base = {
	terminalId: "promised-terminal",
	terminalListed: false,
	terminalBinding: undefined,
	sinceMs: 0,
	answeredAtMs: 0,
	nowMs: 10,
	timeoutMs: 100,
	noAnswerTimeoutMs: 1000,
};

describe("pendingLaunchOutcome", () => {
	it("becomes its terminal once the box lists it, before any agent binding", () => {
		expect(pendingLaunchOutcome({ ...base, terminalListed: true })).toEqual({
			kind: "terminal",
		});
	});

	it("an agent that already ended still attaches instead of waiting out the timeout", () => {
		expect(
			pendingLaunchOutcome({
				...base,
				terminalBinding: { chatSessionId: null },
			}),
		).toEqual({ kind: "terminal" });
	});

	it("becomes the chat the launch turned into, at once", () => {
		expect(
			pendingLaunchOutcome({
				...base,
				terminalListed: true,
				terminalBinding: { chatSessionId: "box-chat" },
			}),
		).toEqual({ kind: "chat", sessionId: "box-chat" });
	});

	it("waits until the deadline, then drops its pane", () => {
		expect(pendingLaunchOutcome(base)).toEqual({ kind: "wait", untilMs: 100 });
		expect(pendingLaunchOutcome({ ...base, nowMs: 100 })).toEqual({
			kind: "drop",
		});
	});

	it("waits for the host's first answer, up to a longer limit", () => {
		expect(
			pendingLaunchOutcome({ ...base, answeredAtMs: null, nowMs: 500 }),
		).toEqual({ kind: "wait", untilMs: 1000 });
		expect(
			pendingLaunchOutcome({ ...base, answeredAtMs: null, nowMs: 1000 }),
		).toEqual({ kind: "drop" });
	});

	it("times the wait from the host's first answer when that comes after provisioning", () => {
		expect(
			pendingLaunchOutcome({ ...base, answeredAtMs: 500, nowMs: 550 }),
		).toEqual({ kind: "wait", untilMs: 600 });
	});

	it("drops a pane with no promised terminal id, which nothing can match", () => {
		expect(pendingLaunchOutcome({ ...base, terminalId: undefined })).toEqual({
			kind: "drop",
		});
	});
});
