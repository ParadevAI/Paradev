import { expect, test } from "bun:test";
import { isChatOpening } from "./isChatOpening";

const opening = {
	status: "loading",
	hasRows: false,
	fresh: false,
	launchWaiting: false,
	explained: false,
} as const;

test("a chat whose history is pending says it is loading", () => {
	expect(isChatOpening(opening)).toBe(true);
});

test("an empty chat that has loaded does not", () => {
	expect(isChatOpening({ ...opening, status: "ready" })).toBe(false);
});

test.each([
	"hasRows",
	"fresh",
	"launchWaiting",
	"explained",
] as const)("a pending chat with %s does not", (reason) => {
	expect(isChatOpening({ ...opening, [reason]: true })).toBe(false);
});
