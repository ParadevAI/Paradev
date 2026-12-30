import { describe, expect, test } from "bun:test";
import { upgradeActionFor } from "./upgradeActionFor";

const catalog = [
	{ family: "pro", name: "Pro" },
	{ family: "team", name: "Team" },
	{ family: "ultra", name: "Ultra" },
];

const owner = {
	catalog,
	provider: "autumn" as const,
	isOwner: true,
	isPlanEnding: false,
};

describe("upgradeActionFor", () => {
	test.each([
		["free", { kind: "upgrade", planName: "Pro", inApp: true }],
		["pro", { kind: "upgrade", planName: "Team", inApp: true }],
		["ultra", { kind: "contact" }],
		["enterprise", { kind: "contact" }],
		["legacy", { kind: "upgrade", planName: null, inApp: true }],
	] as const)("an owner on %s", (tier, action) => {
		expect(upgradeActionFor({ ...owner, tier })).toEqual(action);
	});

	test("an owner whose plans have not loaded", () => {
		expect(
			upgradeActionFor({ ...owner, tier: "pro", catalog: undefined }),
		).toEqual({ kind: "upgrade", planName: null, inApp: false });
	});

	test("an owner billed through Stripe, where the plans page is empty", () => {
		expect(
			upgradeActionFor({ ...owner, tier: "free", provider: "stripe" }),
		).toEqual({ kind: "upgrade", planName: "Pro", inApp: false });
	});

	test("an owner whose plan is about to change", () => {
		expect(
			upgradeActionFor({ ...owner, tier: "team", isPlanEnding: true }),
		).toEqual({ kind: "manage" });
	});

	test("someone who cannot change the plan", () => {
		expect(upgradeActionFor({ ...owner, tier: "pro", isOwner: false })).toEqual(
			{
				kind: "ask-owner",
			},
		);
	});
});
