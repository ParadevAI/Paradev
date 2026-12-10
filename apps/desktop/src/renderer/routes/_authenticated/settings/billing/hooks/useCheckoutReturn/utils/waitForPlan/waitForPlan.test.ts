import { describe, expect, test } from "bun:test";
import { type PlanSnapshot, waitForPlan } from "./waitForPlan";

const free: PlanSnapshot = { plan: "free", autumnPlanId: null };
const team: PlanSnapshot = { plan: "team", autumnPlanId: "team_monthly" };

function planSequence(...plans: (PlanSnapshot | Error)[]) {
	let call = 0;
	return async () => {
		const next = plans[Math.min(call++, plans.length - 1)];
		if (next instanceof Error) throw next;
		return next;
	};
}

const noSleep = async () => {};

describe("waitForPlan", () => {
	test("resolves once the bought plan shows up", async () => {
		expect(
			await waitForPlan({
				planId: "team_monthly",
				fetchPlan: planSequence(free, new Error("offline"), team),
				attempts: 5,
				delayMs: 1,
				sleep: noSleep,
			}),
		).toBe(true);
	});

	test("gives up when the plan never changes", async () => {
		let sleeps = 0;
		expect(
			await waitForPlan({
				planId: "team_monthly",
				fetchPlan: planSequence(free),
				attempts: 3,
				delayMs: 1,
				sleep: async () => {
					sleeps++;
				},
			}),
		).toBe(false);
		expect(sleeps).toBe(2);
	});
});
