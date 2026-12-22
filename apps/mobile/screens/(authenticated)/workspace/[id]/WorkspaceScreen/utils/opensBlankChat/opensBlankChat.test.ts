import { describe, expect, test } from "bun:test";
import { opensBlankChat } from "./opensBlankChat";

const empty = {
	hostKnown: true,
	listed: true,
	empty: true,
	launching: false,
	failedCreate: false,
};

describe("opensBlankChat", () => {
	test.each([
		["listed with no sessions", empty, true],
		["has sessions", { ...empty, empty: false }, false],
		["list not an answer yet (just woke)", { ...empty, listed: false }, false],
		["host not known", { ...empty, hostKnown: false }, false],
		["a cloud launch is starting", { ...empty, launching: true }, false],
		["a cloud create failed", { ...empty, failedCreate: true }, false],
	] as const)("%s", (_, state, opens) => {
		expect(opensBlankChat(state)).toBe(opens);
	});
});
