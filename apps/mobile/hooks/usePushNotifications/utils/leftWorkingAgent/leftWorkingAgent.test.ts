import { expect, test } from "bun:test";
import { leftWorkingAgent } from "./leftWorkingAgent";

const row = {
	id: "w1",
	createdByUserId: "me",
	agentStatus: "working" as const,
};

test("asks only on the way Home from the user's own workspace with an agent at work", () => {
	const left = (change: Partial<Parameters<typeof leftWorkingAgent>[0]> = {}) =>
		leftWorkingAgent({
			from: "/workspace/w1",
			to: "/",
			rows: [row],
			userId: "me",
			...change,
		});
	expect(left()).toBe(true);
	expect(left({ from: "/", to: "/" })).toBe(false);
	expect(left({ to: "/workspace/w1/activity" })).toBe(false);
	expect(left({ rows: [{ ...row, agentStatus: "review" }] })).toBe(false);
	expect(left({ userId: "someone" })).toBe(false);
});
