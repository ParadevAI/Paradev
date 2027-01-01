import { expect, test } from "bun:test";
import { reviewSendState } from "./reviewSendState";

const review = {
	commentCount: 1,
	sending: false,
	hostKnown: false,
	isResolving: false,
};

test("an unreachable host is reported; one still being looked up waits", () => {
	expect(reviewSendState(review)).toBe("unreachable");
	expect(reviewSendState({ ...review, isResolving: true })).toBe("disabled");
	expect(reviewSendState({ ...review, hostKnown: true })).toBe("ready");
});
