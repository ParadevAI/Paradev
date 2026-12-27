import { expect, test } from "bun:test";
import { canCompareTeam, teamBenefit } from "./teamBenefit";

const pro = {
	planTier: "pro",
	billingProvider: "autumn",
	status: "active",
	cancelAt: null,
	scheduledPlanId: null,
} as const;
const team = { environments: 5, advertisedGbHoursPerSeat: 1200 };
const usage = { seats: 2, includedGbMinutes: 90000, usedGbMinutes: 72000 };

test("only a Pro owner with an actionable subscription sees Team", () => {
	expect(canCompareTeam("owner", pro)).toBe(true);
	expect(canCompareTeam("member", pro)).toBe(false);
	expect(canCompareTeam("owner", undefined)).toBe(false);
	for (const planTier of ["free", "team", "ultra", "enterprise"]) {
		expect(canCompareTeam("owner", { ...pro, planTier })).toBe(false);
	}
});

test("a queued change or payment problem takes precedence", () => {
	expect(canCompareTeam("owner", { ...pro, scheduledPlanId: "ultra" })).toBe(
		false,
	);
	expect(canCompareTeam("owner", { ...pro, cancelAt: new Date(0) })).toBe(
		false,
	);
	expect(canCompareTeam("owner", { ...pro, status: "past_due" })).toBe(false);
});

test("compares the pooled Cloud allowance at 80 percent", () => {
	expect(teamBenefit({ team, usage })).toEqual({
		kind: "usage",
		fraction: 0.8,
		gbHours: 1200,
	});
	expect(
		teamBenefit({ team, usage: { ...usage, usedGbMinutes: 71999 } }),
	).toEqual({ kind: "new_workspace" });
});

test("keeps the basic invitation without making a usage claim for unknown or larger allowances", () => {
	expect(teamBenefit({ team })).toEqual({ kind: "new_workspace" });
	expect(
		teamBenefit({ team, usage: { ...usage, includedGbMinutes: null } }),
	).toEqual({ kind: "new_workspace" });
	expect(teamBenefit({ team, usage: { ...usage, seats: 1 } })).toEqual({
		kind: "new_workspace",
	});
});

test("Team must have room for at least one more environment", () => {
	expect(teamBenefit({ team, usedEnvironments: 3 })).toEqual({
		kind: "environments",
		count: 5,
	});
	expect(teamBenefit({ team, usedEnvironments: 5, usage })).toBeNull();
});

test("a Team seat license can increase the environment cap without a flat grant", () => {
	const seatTeam = { ...team, environments: null, environmentsPerSeat: 10 };
	const benefit = { kind: "environments", count: 10, perSeat: true } as const;
	expect(teamBenefit({ team: seatTeam, usedEnvironments: 2 })).toEqual(benefit);
	expect(teamBenefit({ team: seatTeam, usedEnvironments: 10, usage })).toEqual(
		benefit,
	);
	expect(
		teamBenefit({ team: seatTeam, usedEnvironments: 20, usage }),
	).toBeNull();
});
