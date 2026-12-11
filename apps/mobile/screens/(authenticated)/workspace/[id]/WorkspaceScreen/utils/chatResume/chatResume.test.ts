import { expect, test } from "bun:test";
import {
	chatResume,
	MAX_RESUMES,
	resumeDelayMs,
	resumeWanted,
	stoppedOnBox,
} from "./chatResume";

const stopped = { checking: false, wanted: true, resumable: true, failures: 0 };

test("a stopped chat resumes", () => {
	expect(chatResume(stopped)).toBe("resuming");
});

test("a chat still resumes after fewer failures than the limit", () => {
	expect(chatResume({ ...stopped, failures: MAX_RESUMES - 1 })).toBe(
		"resuming",
	);
});

test("out of tries, the chat stops and offers Resume", () => {
	expect(chatResume({ ...stopped, failures: MAX_RESUMES })).toBe("stopped");
});

test("a stopped chat with no agent session to load offers no Resume", () => {
	expect(chatResume({ ...stopped, resumable: false })).toBe("unresumable");
});

test("a chat the box has not answered for is checking", () => {
	expect(chatResume({ ...stopped, checking: true })).toBe("checking");
});

test("a chat that does not need a resume is left alone", () => {
	expect(chatResume({ ...stopped, wanted: false })).toBe("none");
});

test("the first try runs at once", () => {
	expect(resumeDelayMs(0)).toBe(0);
});

test("each later try waits twice as long", () => {
	expect([1, 2].map(resumeDelayMs)).toEqual([1_000, 2_000]);
});

const session = {
	harness: "claude",
	harnessSessionId: "h1",
	closedByUser: false,
};

test("a chat the box no longer runs is stopped on the box", () => {
	expect(stoppedOnBox({ live: false, session })).toBe(true);
});

test("a running chat is not stopped", () => {
	expect(stoppedOnBox({ live: true, session })).toBe(false);
});

test("a chat a person closed is not stopped, it ended", () => {
	expect(
		stoppedOnBox({ live: false, session: { ...session, closedByUser: true } }),
	).toBe(false);
});

test("an unanswered chat is not stopped", () => {
	expect(stoppedOnBox(undefined)).toBe(false);
});

test("a cloud chat the box runs does not resume on a stale listed row", () => {
	expect(
		resumeWanted({
			cloud: true,
			listedClosed: true,
			unlistedResume: false,
			boxStopped: false,
		}),
	).toBe(false);
});

test("a computer host's chat resumes on its listed row", () => {
	expect(
		resumeWanted({
			cloud: false,
			listedClosed: true,
			unlistedResume: false,
			boxStopped: false,
		}),
	).toBe(true);
});
