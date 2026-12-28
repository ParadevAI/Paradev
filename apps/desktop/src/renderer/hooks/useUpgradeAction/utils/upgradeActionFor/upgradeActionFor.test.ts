import { describe, expect, test } from "bun:test";
import { upgradeActionFor } from "./upgradeActionFor";

const catalog = [
	{ family: "pro", name: "Pro" },
	{ family: "team", name: "Team" },
	{ family: "ultra", name: "Ultra" },
];

const owner = { catalog, isOwner: true, isPlanEnding: false };

describe("upgradeActionFor", () => {
	test.each([
		["free", { kind: "upgrade", planName: "Pro" }],
		["pro", { kind: "upgrade", planName: "Team" }],
		["ultra", { kind: "contact" }],
		["enterprise", { kind: "contact" }],
		["legacy", { kind: "upgrade", planName: null }],
	] as const)("an owner on %s", (tier, action) => {
		expect(upgradeActionFor({ ...owner, tier })).toEqual(action);
	});

	test("an owner whose plans have not loaded", () => {
		expect(
			upgradeActionFor({ ...owner, tier: "pro", catalog: undefined }),
		).toEqual({ kind: "upgrade", planName: null });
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
