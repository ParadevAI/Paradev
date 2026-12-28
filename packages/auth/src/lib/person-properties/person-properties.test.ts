import { expect, test } from "bun:test";
import { type SetMessage, sendPersonProperties } from "./person-properties";

function setup(tiers: Record<string, string | Error>) {
	const captured: SetMessage[] = [];
	const reads: string[] = [];
	return {
		captured,
		reads,
		deps: {
			planTier: async (organizationId: string) => {
				reads.push(organizationId);
				const tier = tiers[organizationId];
				if (tier instanceof Error) throw tier;
				return tier ?? "free";
			},
			capture: (message: SetMessage) => {
				captured.push(message);
			},
		},
	};
}

test("each person gets their onboarded state and the tier of their organization", async () => {
	const { captured, reads, deps } = setup({ "org-paid": "team" });
	await sendPersonProperties(
		[
			{ userId: "u1", onboarded: true, organizationId: "org-paid" },
			{ userId: "u2", onboarded: false, organizationId: "org-paid" },
			{ userId: "u3", onboarded: true, organizationId: null },
		],
		deps,
	);

	expect(captured.map((m) => [m.distinctId, m.properties.$set])).toEqual([
		["u1", { onboarded: true, plan_tier: "team" }],
		["u2", { onboarded: false, plan_tier: "team" }],
		["u3", { onboarded: true, plan_tier: "free" }],
	]);
	expect(reads).toEqual(["org-paid"]);
});

test("a tier that cannot be read is left out instead of sent as free", async () => {
	const { captured, deps } = setup({ "org-down": new Error("autumn down") });
	await sendPersonProperties(
		[
			{ userId: "u1", onboarded: true, organizationId: "org-down" },
			{ userId: "u2", onboarded: false, organizationId: "org-down" },
		],
		deps,
	);

	expect(captured.map((m) => [m.distinctId, m.properties.$set])).toEqual([
		["u1", { onboarded: true }],
		["u2", { onboarded: false }],
	]);
});
