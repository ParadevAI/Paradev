import { expect, test } from "bun:test";
import { unlistedChat } from "./unlistedChat";

const session = {
	harness: "claude",
	harnessSessionId: "h1",
	closedByUser: false,
};
const unlisted = {
	cloud: true,
	sessionId: "c1",
	listed: false,
	storedChat: true,
	starting: false,
	check: { live: false, session },
};

test("a chat the box closed when it restarted resumes", () => {
	expect(unlistedChat(unlisted)).toBe("resume");
});

test("a chat is checking until the box answers for it", () => {
	expect(unlistedChat({ ...unlisted, check: undefined })).toBe("checking");
});

test("a chat a person closed has ended", () => {
	expect(
		unlistedChat({
			...unlisted,
			check: { live: false, session: { ...session, closedByUser: true } },
		}),
	).toBe("ended");
});

test("a chat the box has no row for has ended", () => {
	expect(
		unlistedChat({ ...unlisted, check: { live: false, session: null } }),
	).toBe("ended");
});

test("a chat with no agent session to load has ended", () => {
	expect(
		unlistedChat({
			...unlisted,
			check: { live: false, session: { ...session, harnessSessionId: null } },
		}),
	).toBe("ended");
});

test("a chat the box runs but did not list yet is live", () => {
	expect(unlistedChat({ ...unlisted, check: { live: true, session } })).toBe(
		"live",
	);
});

test("a listed chat, a session the API does not keep, a launch and a computer's chat are not checked", () => {
	expect(unlistedChat({ ...unlisted, listed: true })).toBe("none");
	expect(unlistedChat({ ...unlisted, storedChat: false })).toBe("none");
	expect(unlistedChat({ ...unlisted, starting: true })).toBe("none");
	expect(unlistedChat({ ...unlisted, cloud: false })).toBe("none");
});
