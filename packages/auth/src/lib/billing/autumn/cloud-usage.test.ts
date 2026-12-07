import { describe, expect, test } from "bun:test";
import {
	type CloudUsage,
	cloudUsageFromBalances,
	creditQuoteOf,
	creditsUsdOf,
} from "./cloud-usage";

type Balances = Parameters<typeof cloudUsageFromBalances>[0];

const RESET = Date.UTC(2026, 10, 1);

/** A Team version priced for one customer; the pack row below was bought on catalog Team. */
const CUSTOM_TEAM_PLAN = {
	id: "team",
	name: "Team",
	items: [
		{
			featureId: "box_gb_minutes",
			price: { amount: 0.5, interval: "month", billingUnits: 1000 },
		},
		{
			featureId: "box_gb_minutes",
			price: { amount: 0.04, interval: "one_off", billingUnits: 60 },
		},
	],
};

function boxBalance(overrides: Partial<Balances[string]>): Balances {
	return {
		box_gb_minutes: {
			featureId: "box_gb_minutes",
			granted: 9600,
			remaining: 9600,
			usage: 0,
			unlimited: false,
			overageAllowed: true,
			maxPurchase: null,
			nextResetAt: RESET,
			...overrides,
		},
	};
}

describe("cloudUsageFromBalances", () => {
	test("usage inside the included amount has no overage", () => {
		expect(
			cloudUsageFromBalances(boxBalance({ usage: 2400, remaining: 7200 })),
		).toEqual({
			includedGbMinutes: 9600,
			usedGbMinutes: 2400,
			overageGbMinutes: 0,
			prepaidGbMinutes: 0,
			remainingGbMinutes: 7200,
			bought: { grantedGbMinutes: 0, remainingGbMinutes: 0, remainingUsd: 0 },
			freeCredits: { grantedGbMinutes: 0, remainingGbMinutes: 0 },
			seats: null,
			overageLimit: { type: "none" },
			limitReached: false,
			autoTopup: null,
			overagePerGbHour: null,
			boughtPerGbHour: null,
			pack: null,
			resetsAt: new Date(RESET).toISOString(),
		});
	});

	test("usage past the included amount is overage", () => {
		expect(
			cloudUsageFromBalances(boxBalance({ usage: 10560, remaining: -960 })),
		).toMatchObject({ usedGbMinutes: 10560, overageGbMinutes: 960 });
	});

	test("an unlimited balance has no included amount and no overage", () => {
		expect(
			cloudUsageFromBalances(
				boxBalance({ unlimited: true, usage: 50000, nextResetAt: null }),
			),
		).toEqual({
			includedGbMinutes: null,
			usedGbMinutes: 50000,
			overageGbMinutes: 0,
			prepaidGbMinutes: 0,
			remainingGbMinutes: null,
			bought: { grantedGbMinutes: 0, remainingGbMinutes: 0, remainingUsd: 0 },
			freeCredits: { grantedGbMinutes: 0, remainingGbMinutes: 0 },
			seats: null,
			overageLimit: { type: "none" },
			limitReached: false,
			autoTopup: null,
			overagePerGbHour: null,
			boughtPerGbHour: null,
			pack: null,
			resetsAt: null,
		});
	});

	test("a customer without the feature has no cloud usage", () => {
		expect(cloudUsageFromBalances({})).toBeNull();
	});

	test("bought packs, with credit carried from an earlier pack, are apart from the monthly pool and from a granted credit, and priced as bought", () => {
		const usage = cloudUsageFromBalances(
			boxBalance({
				granted: 446000,
				usage: 392000,
				remaining: 54000,
				breakdown: [
					{
						id: "monthly",
						planId: null,
						includedGrant: 360000,
						prepaidGrant: 0,
						remaining: 0,
						usage: 360000,
						unlimited: false,
						reset: { interval: "month", resetsAt: RESET },
						price: null,
						expiresAt: null,
					},
					{
						id: "pack",
						planId: "team",
						includedGrant: 20000,
						prepaidGrant: 60000,
						remaining: 50000,
						usage: 30000,
						unlimited: false,
						reset: { interval: "one_off", resetsAt: null },
						price: {
							amount: 0.06,
							billingUnits: 60,
							billingMethod: "prepaid",
							maxPurchase: null,
						},
						expiresAt: null,
					},
					{
						id: "credit",
						planId: null,
						includedGrant: 6000,
						prepaidGrant: 0,
						remaining: 4000,
						usage: 2000,
						unlimited: false,
						reset: { interval: "one_off", resetsAt: null },
						price: null,
						expiresAt: null,
					},
				],
			}),
			{
				autoTopups: [
					{
						featureId: "box_gb_minutes",
						enabled: true,
						threshold: 15000,
						quantity: 60000,
					},
				],
			},
			CUSTOM_TEAM_PLAN,
		);
		expect(usage).toMatchObject({
			overagePerGbHour: 0.03,
			boughtPerGbHour: expect.closeTo(0.06),
			pack: { gbMinutes: 60, price: 0.04 },
			includedGbMinutes: 360000,
			usedGbMinutes: 360000,
			overageGbMinutes: 0,
			prepaidGbMinutes: 54000,
			remainingGbMinutes: 54000,
			bought: {
				grantedGbMinutes: 80000,
				remainingGbMinutes: 50000,
				remainingUsd: expect.closeTo(50),
			},
			freeCredits: { grantedGbMinutes: 6000, remainingGbMinutes: 4000 },
			autoTopup: {
				enabled: true,
				thresholdGbMinutes: 15000,
				quantityGbMinutes: 60000,
			},
		});
	});

	test.each([
		["no spend limit is no cap", {}, { type: "none" }],
		[
			"overage turned off is a cap of zero",
			{ overageAllowed: [{ featureId: "box_gb_minutes", enabled: false }] },
			{ type: "absolute", gbMinutes: 0 },
		],
		[
			"an absolute spend limit is a cap in GB-minutes",
			{
				spendLimits: [
					{ featureId: "box_gb_minutes", enabled: true, overageLimit: 6000 },
				],
			},
			{ type: "absolute", gbMinutes: 6000 },
		],
		[
			"a percentage spend limit stays a percentage",
			{
				spendLimits: [
					{
						featureId: "box_gb_minutes",
						enabled: true,
						limitType: "usage_percentage",
						overageLimit: 300,
					},
				],
			},
			{ type: "usage_percentage", percent: 300 },
		],
	] as const)("%s", (_, billingControls, overageLimit) => {
		expect(
			cloudUsageFromBalances(boxBalance({}), billingControls as never)
				?.overageLimit,
		).toEqual(overageLimit);
	});

	test.each([
		["no cap is never reached", {}, -50000, false],
		[
			"overage off is reached at nothing left",
			{ overageAllowed: [{ featureId: "box_gb_minutes", enabled: false }] },
			0,
			true,
		],
		[
			"overage off is not reached while some is left",
			{ overageAllowed: [{ featureId: "box_gb_minutes", enabled: false }] },
			1,
			false,
		],
		[
			"an absolute cap is reached at that much overage",
			{
				spendLimits: [
					{ featureId: "box_gb_minutes", enabled: true, overageLimit: 6000 },
				],
			},
			-6000,
			true,
		],
		[
			"an absolute cap is not reached below it",
			{
				spendLimits: [
					{ featureId: "box_gb_minutes", enabled: true, overageLimit: 6000 },
				],
			},
			-5999,
			false,
		],
		[
			"a percentage cap is not known",
			{
				spendLimits: [
					{
						featureId: "box_gb_minutes",
						enabled: true,
						limitType: "usage_percentage",
						overageLimit: 300,
					},
				],
			},
			-50000,
			null,
		],
		[
			"a hard usage limit is not known",
			{
				usageLimits: [
					{
						featureId: "box_gb_minutes",
						enabled: true,
						limit: 9600,
						interval: "month",
					},
				],
			},
			0,
			null,
		],
	] as const)("limit reached: %s", (_, billingControls, remaining, reached) => {
		expect(
			cloudUsageFromBalances(
				boxBalance({ remaining }),
				billingControls as never,
			)?.limitReached,
		).toBe(reached);
	});
});

describe("bought credits at different prices", () => {
	test("each pack's remaining credit keeps its own price", () => {
		const pack = (remaining: number, amount: number) => ({
			id: `pack-${amount}`,
			planId: "team",
			includedGrant: 0,
			prepaidGrant: 60000,
			remaining,
			usage: 60000 - remaining,
			unlimited: false,
			reset: { interval: "one_off" as const, resetsAt: null },
			price: {
				amount,
				billingUnits: 60,
				billingMethod: "prepaid" as const,
				maxPurchase: null,
			},
			expiresAt: null,
		});
		const usage = cloudUsageFromBalances(
			boxBalance({ breakdown: [pack(6000, 0.06), pack(60000, 0.04)] }),
		);
		expect(usage?.bought?.remainingUsd).toBeCloseTo(6 + 40);
	});
});

describe("creditsUsdOf", () => {
	const usage = {
		pack: { gbMinutes: 60, price: 0.06 },
		remainingGbMinutes: 303_990,
		autoTopup: {
			enabled: true,
			thresholdGbMinutes: 6000,
			quantityGbMinutes: 60_000,
		},
	} as CloudUsage;

	test("prices the purchase options and the top-up at the pack price", () => {
		const credits = creditsUsdOf(usage);
		expect(credits?.allowanceAndCreditsRemainingUsd).toBeCloseTo(303.99);
		expect(credits?.purchasePresetsUsd).toEqual([30, 60, 150, 300]);
		expect(credits?.purchaseMinUsd).toBeCloseTo(6);
		expect(credits?.purchaseMaxUsd).toBeCloseTo(1800);
		expect(credits?.autoTopup?.thresholdUsd).toBeCloseTo(6);
		expect(credits?.autoTopup?.amountUsd).toBeCloseTo(60);
		expect(credits?.autoTopupThresholdMinUsd).toBeCloseTo(0.06);
		expect(credits?.autoTopupThresholdMaxUsd).toBeCloseTo(6000);
		expect(credits?.autoTopupDefaultUsd.thresholdUsd).toBeCloseTo(6);
		expect(credits?.autoTopupDefaultUsd.amountUsd).toBeCloseTo(60);
	});

	test("keeps the whole balance negative in overage", () => {
		const credits = creditsUsdOf({ ...usage, remainingGbMinutes: -6000 });
		expect(credits?.allowanceAndCreditsRemainingUsd).toBeCloseTo(-6);
	});

	test("a plan that sells no credits, or a cached value without a pack, has none", () => {
		expect(creditsUsdOf({ ...usage, pack: null })).toBeNull();
		expect(creditsUsdOf({ ...usage, pack: undefined } as never)).toBeNull();
		expect(creditQuoteOf({ ...usage, pack: null }, 50)).toBeNull();
	});

	test("a quote is what the server will charge for the typed dollars", () => {
		expect(creditQuoteOf(usage, 50)?.purchaseUsd).toBeCloseTo(49.98);
		expect(creditQuoteOf(usage, 1)?.purchaseUsd).toBeNull();
	});

	test("a threshold quote is whole packs from one pack up; 0 sets none", () => {
		expect(creditQuoteOf(usage, 1)?.thresholdUsd).toBeCloseTo(0.96);
		expect(creditQuoteOf(usage, 0.05)?.thresholdUsd).toBeNull();
		expect(creditQuoteOf(usage, 0)?.thresholdUsd).toBeNull();
		expect(creditQuoteOf(usage, 6001)?.thresholdUsd).toBeNull();
	});

	test("the threshold minimum shown is the smallest the quote accepts", () => {
		const bigPack = { ...usage, pack: { gbMinutes: 600, price: 0.6 } };
		const min = creditsUsdOf(bigPack)?.autoTopupThresholdMinUsd ?? 0;
		expect(min).toBeCloseTo(0.6);
		expect(creditQuoteOf(bigPack, min)?.thresholdUsd).toBeCloseTo(min);
	});
});
