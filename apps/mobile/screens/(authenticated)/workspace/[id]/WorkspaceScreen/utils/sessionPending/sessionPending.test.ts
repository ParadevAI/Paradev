import { expect, test } from "bun:test";
import { sessionPending } from "./sessionPending";

const settlingUnlisted = {
	cloud: true,
	settling: true,
	sessionId: "c1",
	listed: false,
	stored: null,
};

test("an unlisted cloud session is pending while the box settles and the API has not answered", () => {
	expect(sessionPending(settlingUnlisted)).toBe(true);
});

test("a chat the API keeps is pending while the box settles", () => {
	expect(sessionPending({ ...settlingUnlisted, stored: true })).toBe(true);
});

test("a session the API does not keep is not pending", () => {
	expect(sessionPending({ ...settlingUnlisted, stored: false })).toBe(false);
});

test("an unlisted session is pending on an awake box until the API answers", () => {
	expect(sessionPending({ ...settlingUnlisted, settling: false })).toBe(true);
});

test("once the box has settled and the API has answered, the box's list wins", () => {
	expect(
		sessionPending({ ...settlingUnlisted, settling: false, stored: true }),
	).toBe(false);
});

test("a session the box lists is settled", () => {
	expect(sessionPending({ ...settlingUnlisted, listed: true })).toBe(false);
});

test("a computer's session is never pending", () => {
	expect(sessionPending({ ...settlingUnlisted, cloud: false })).toBe(false);
});
