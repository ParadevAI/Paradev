import { describe, expect, it } from "bun:test";
import { pendingLaunchOutcome } from "./pendingLaunchOutcome";

const base = {
	terminalId: "promised-terminal",
	terminalListed: false,
	terminalBinding: undefined,
	sinceMs: 0,
	readyAtMs: 0,
	workspaceFailed: false,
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

	it("waits until the deadline, then fails", () => {
		expect(pendingLaunchOutcome(base)).toEqual({ kind: "wait", untilMs: 100 });
		expect(pendingLaunchOutcome({ ...base, nowMs: 100 })).toEqual({
			kind: "failed",
		});
	});

	it("waits for the host's first answer, up to a longer limit", () => {
		expect(
			pendingLaunchOutcome({ ...base, answeredAtMs: null, nowMs: 500 }),
		).toEqual({ kind: "wait", untilMs: 1000 });
		expect(
			pendingLaunchOutcome({ ...base, answeredAtMs: null, nowMs: 1000 }),
		).toEqual({ kind: "failed" });
	});

	it("does not count the time the workspace row provisions", () => {
		const noAnswer = { ...base, answeredAtMs: null };
		expect(
			pendingLaunchOutcome({ ...noAnswer, readyAtMs: null, nowMs: 5000 }),
		).toEqual({ kind: "wait", untilMs: null });
		expect(
			pendingLaunchOutcome({ ...noAnswer, readyAtMs: 5000, nowMs: 5500 }),
		).toEqual({ kind: "wait", untilMs: 6000 });
	});

	it("fails at once when the workspace row fails to provision", () => {
		expect(
			pendingLaunchOutcome({
				...base,
				answeredAtMs: null,
				workspaceFailed: true,
			}),
		).toEqual({ kind: "failed" });
	});

	it("still attaches to its terminal when it arrives after the failure", () => {
		expect(
			pendingLaunchOutcome({ ...base, nowMs: 5000, terminalListed: true }),
		).toEqual({ kind: "terminal" });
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
