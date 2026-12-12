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

test("a chat the box has no row for opens live, as desktop's pane does", () => {
	expect(
		unlistedChat({ ...unlisted, check: { live: false, session: null } }),
	).toBe("open");
});

test("a chat the box runs but did not list yet opens live", () => {
	expect(unlistedChat({ ...unlisted, check: { live: true, session } })).toBe(
		"open",
	);
});

test("a listed chat is not checked", () => {
	expect(unlistedChat({ ...unlisted, listed: true })).toBe("none");
});

test("a session the API does not keep as a chat is not checked", () => {
	expect(unlistedChat({ ...unlisted, storedChat: false })).toBe("none");
});

test("a chat that is still launching is not checked", () => {
	expect(unlistedChat({ ...unlisted, starting: true })).toBe("none");
});

test("a computer's chat is not checked", () => {
	expect(unlistedChat({ ...unlisted, cloud: false })).toBe("none");
});
