import { describe, expect, test } from "bun:test";
import {
	type AutumnCatalogPlan,
	catalogPlansFrom,
	defaultMachineSize,
	familyForPlan,
	finiteSeatLimit,
	fromAutumnRest,
	gbHourPackPricePerGbHour,
	gbHourPurchase,
	gbHourPurchaseForUsd,
	gbHourRatesOf,
	type InvoiceLines,
	invoicePurchase,
	isCloudUsageRefusal,
	lineupRatePerGbHour,
	machineSpec,
	maxYearlyDiscount,
	memberCapOf,
	offeredMachineSizes,
	offersYearlyDiscount,
	planAllowsAutomations,
	planAllowsTriggerKind,
	planCatalogFromAutumn,
	planForInterval,
	planTierFromSubscription,
	requiredPlanForTriggerKind,
	resolveCurrentPlan,
	seatPriceOf,
	seatPricePerMonth,
	seatProductPlanNames,
	subscriptionIsYearly,
} from "./billing";
import { LAUNCHED_TRIGGER_KINDS } from "./constants";

describe("planAllowsAutomations", () => {
	test("free cannot, paid plans can", () => {
		expect(planAllowsAutomations("free")).toBe(false);
		expect(planAllowsAutomations("pro")).toBe(true);
		expect(planAllowsAutomations("enterprise")).toBe(true);
	});
});

describe("planTierFromSubscription", () => {
	test("no subscription is free", () => {
		expect(planTierFromSubscription(null)).toBe("free");
		expect(planTierFromSubscription(undefined)).toBe("free");
	});

	test("a paying subscription resolves to its plan", () => {
		expect(planTierFromSubscription({ plan: "pro", status: "active" })).toBe(
			"pro",
		);
		expect(
			planTierFromSubscription({ plan: "enterprise", status: "trialing" }),
		).toBe("enterprise");
		// Stripe is still retrying; access continues through its dunning window.
		expect(planTierFromSubscription({ plan: "pro", status: "past_due" })).toBe(
			"pro",
		);
	});

	test("a lapsed subscription is free again", () => {
		expect(planTierFromSubscription({ plan: "pro", status: "canceled" })).toBe(
			"free",
		);
		expect(planTierFromSubscription({ plan: "free", status: "active" })).toBe(
			"free",
		);
	});
});

describe("planAllowsTriggerKind", () => {
	test("free plans get no trigger kinds at all", () => {
		expect(planAllowsTriggerKind("free", "schedule")).toBe(false);
		expect(planAllowsTriggerKind("free", "slack")).toBe(false);
		expect(planAllowsTriggerKind("free", "microsoft_teams")).toBe(false);
	});

	test("pro gets schedules and the pro providers but not the enterprise ones", () => {
		expect(planAllowsTriggerKind("pro", "schedule")).toBe(true);
		expect(planAllowsTriggerKind("pro", "slack")).toBe(true);
		expect(planAllowsTriggerKind("pro", "linear")).toBe(true);
		expect(planAllowsTriggerKind("pro", "microsoft_teams")).toBe(false);
	});

	test("enterprise gets everything", () => {
		for (const kind of LAUNCHED_TRIGGER_KINDS) {
			expect(planAllowsTriggerKind("enterprise", kind)).toBe(true);
		}
	});

	test("an unknown kind is unrestricted rather than blocked", () => {
		// The map gates known providers; it is not an allowlist, so a kind it
		// has never heard of must not become accidentally ungateable-but-blocked.
		expect(requiredPlanForTriggerKind("not_a_provider")).toBeUndefined();
		expect(planAllowsTriggerKind("free", "not_a_provider")).toBe(true);
	});
});

/**
 * The drift guard, and the reason this file exists.
 *
 * Adding a provider is a code-only change everywhere else, so nothing forces
 * whoever adds one to think about billing — and a kind missing from the map is
 * silently free for everybody, when automations as a whole are Pro. This
 * fails the moment that happens.
 */
describe("every launched provider is priced", () => {
	for (const kind of LAUNCHED_TRIGGER_KINDS) {
		test(`${kind}`, () => {
			expect(requiredPlanForTriggerKind(kind)).toBeDefined();
			expect(planAllowsTriggerKind("free", kind)).toBe(false);
		});
	}
});

describe("resolveCurrentPlan", () => {
	test("prefers the live subscription plan over a stale session plan", () => {
		expect(
			resolveCurrentPlan({
				subscriptionPlan: "pro",
				sessionPlan: "free",
				subscriptionsLoaded: true,
			}),
		).toBe("pro");
	});

	test("treats loaded subscriptions with no active plan as free", () => {
		expect(
			resolveCurrentPlan({
				subscriptionPlan: null,
				sessionPlan: "pro",
				subscriptionsLoaded: true,
			}),
		).toBe("free");
	});

	test("falls back to the session plan while subscriptions are still loading", () => {
		expect(
			resolveCurrentPlan({
				subscriptionPlan: null,
				sessionPlan: "pro",
				subscriptionsLoaded: false,
			}),
		).toBe("pro");
	});

	test("supports enterprise subscriptions", () => {
		expect(
			resolveCurrentPlan({
				subscriptionPlan: "enterprise",
				sessionPlan: "free",
				subscriptionsLoaded: true,
			}),
		).toBe("enterprise");
	});
});

describe("isCloudUsageRefusal", () => {
	test("matches only the two refusal keys a box start can answer with", () => {
		for (const i18nKey of [
			"serverError.cloudWorkspace.cloudNeedsPaidPlan",
			"serverError.cloudWorkspace.usageLimitReached",
		]) {
			expect(isCloudUsageRefusal({ data: { i18nKey } })).toBe(true);
			expect(isCloudUsageRefusal({ cause: { i18nKey } })).toBe(true);
		}
		expect(
			isCloudUsageRefusal({
				data: {
					i18nKey: "serverError.cloudWorkspace.cloudSandboxesAreInternalOnly",
				},
			}),
		).toBe(false);
		expect(isCloudUsageRefusal(new Error("network"))).toBe(false);
		expect(isCloudUsageRefusal(null)).toBe(false);
	});
});

function seatLicense(
	id: string,
	seatPrice: number,
	interval: "month" | "year",
	gbMinutes: number,
): AutumnCatalogPlan {
	return {
		id,
		name: id,
		price: { amount: seatPrice, interval },
		items: [{ featureId: "box_gb_minutes", included: gbMinutes }],
	};
}

function parentPlan(
	id: string,
	licensePlanId: string,
	metadata: Record<string, unknown>,
): AutumnCatalogPlan {
	return {
		id,
		name: id,
		metadata,
		licenses: [{ licensePlanId }],
		items: [
			{
				featureId: "box_gb_minutes",
				price: { amount: 1, interval: "one_off", billingUnits: 1000 },
			},
			{
				featureId: "box_gb_minutes",
				included: 0,
				price: { amount: 1, interval: "month", billingUnits: 1000 },
			},
		],
	};
}

const lineup = planCatalogFromAutumn([
	seatLicense("ultra_seat", 200, "month", 240000),
	seatLicense("ultra_seat_annual", 2400, "year", 240000),
	seatLicense("pro_seat", 20, "month", 19200),
	seatLicense("pro_seat_annual", 192, "year", 19200),
	parentPlan("ultra", "ultra_seat", {
		self_serve: true,
		family: "ultra",
		display_order: 3,
		max_seats: 2147483647,
	}),
	parentPlan("ultra_annual", "ultra_seat_annual", {
		self_serve: true,
		family: "ultra",
		display_order: 3,
	}),
	parentPlan("pro_v2_annual", "pro_seat_annual", {
		self_serve: true,
		family: "pro",
		display_order: 1,
		max_seats: 5,
	}),
	parentPlan("pro_v2", "pro_seat", {
		self_serve: true,
		family: "pro",
		display_order: 1,
	}),
	{
		id: "pro",
		name: "Pro",
		metadata: { self_serve: false, family: "pro" },
		items: [{ featureId: "seats", price: { amount: 20, interval: "month" } }],
	},
	parentPlan("enterprise", "pro_seat", { family: "enterprise" }),
	parentPlan("broken", "missing_seat", { self_serve: true, family: "broken" }),
]);

describe("planCatalogFromAutumn", () => {
	test("prices each family from its seat license and orders by display_order", () => {
		expect(lineup.map((family) => family.family)).toEqual(["pro", "ultra"]);
		const [pro] = lineup;
		expect(pro?.monthly).toEqual({
			id: "pro_v2",
			name: "pro_v2",
			interval: "month",
			seatPrice: 20,
		});
		expect(pro?.yearly?.id).toBe("pro_v2_annual");
		expect(pro?.gbMinutesPerSeat).toBe(19200);
		expect(pro?.overagePerGbHour).toBe(0.06);
		expect(pro?.pack).toEqual({ gbMinutes: 1000, price: 1 });
	});

	test("Pro keeps its GB-minute grant but does not advertise cloud", () => {
		const [pro, ultra] = lineup;
		if (!pro || !ultra) throw new Error("lineup");
		expect(pro.gbMinutesPerSeat).toBe(19200);
		expect(pro.advertisedGbHoursPerSeat).toBeNull();
		expect(ultra.advertisedGbHoursPerSeat).toBe(4000);
	});

	test("a family takes its member cap from any of its plans", () => {
		const [pro, ultra] = lineup;
		expect(pro?.maxSeats).toBe(5);
		expect(ultra?.maxSeats).toBe(2147483647);
		expect(finiteSeatLimit(pro?.maxSeats)).toBe(5);
		expect(finiteSeatLimit(ultra?.maxSeats)).toBeNull();
		expect(finiteSeatLimit(null)).toBeNull();
	});

	test("a customer's max_seats raises the plan's cap but never lowers or adds one", () => {
		const pro = { max_seats: 5 };
		const team = { max_seats: 2147483647 };
		expect(memberCapOf(pro, null)).toBe(5);
		expect(memberCapOf(pro, { max_seats: 25 })).toBe(25);
		expect(memberCapOf(pro, { max_seats: 3 })).toBe(5);
		expect(memberCapOf(team, { max_seats: 25 })).toBeNull();
		expect(memberCapOf({}, { max_seats: 25 })).toBeNull();
	});

	test("a cap is a whole number of members; anything else declares none", () => {
		expect(memberCapOf({ max_seats: 5.5 }, null)).toBe(5);
		expect(memberCapOf({ max_seats: "5" }, null)).toBeNull();
		expect(memberCapOf({ max_seats: 0 }, null)).toBeNull();
	});

	test("a GB-hour purchase rounds up to whole pack units, never past the maximum", () => {
		const perGbHour = { gbMinutes: 60, price: 0.06 };
		expect(gbHourPurchase(perGbHour, 500)).toEqual({
			gbMinutes: 30000,
			price: 30,
		});
		expect(gbHourPackPricePerGbHour(perGbHour)).toBeCloseTo(0.06);
		expect(gbHourPurchase({ gbMinutes: 1000, price: 1 }, 100)).toEqual({
			gbMinutes: 6000,
			price: 6,
		});
		expect(gbHourPurchase(perGbHour, 50_000)).toEqual({
			gbMinutes: 1_800_000,
			price: 1800,
		});
	});

	test("dollars buy whole pack units, never more than the amount, inside the purchase range", () => {
		const perGbHour = { gbMinutes: 60, price: 0.06 };
		expect(gbHourPurchaseForUsd(perGbHour, 50)?.gbMinutes).toBe(833 * 60);
		expect(gbHourPurchaseForUsd(perGbHour, 50)?.price).toBeCloseTo(49.98);
		expect(gbHourPurchaseForUsd(perGbHour, 30)?.gbMinutes).toBe(500 * 60);
		expect(gbHourPurchaseForUsd(perGbHour, 5)).toBeNull();
		expect(gbHourPurchaseForUsd(perGbHour, 2000)).toBeNull();
		expect(gbHourPurchaseForUsd({ gbMinutes: 6000, price: 6 }, 11)).toEqual({
			gbMinutes: 6000,
			price: 6,
		});
	});

	test("a seat license without cloud minutes leaves the family without included hours", () => {
		const [pro] = planCatalogFromAutumn([
			{
				id: "pro_seat",
				name: "Pro seat",
				price: { amount: 20, interval: "month" },
				items: [],
			},
			{
				id: "pro_v2",
				name: "Pro",
				metadata: { self_serve: true, family: "pro" },
				licenses: [{ licensePlanId: "pro_seat" }],
				items: [],
			},
		]);
		expect(pro?.monthly?.seatPrice).toBe(20);
		expect(pro?.gbMinutesPerSeat).toBeNull();
		expect(pro?.pack).toBeNull();
	});

	test("a yearly plan without a discount is not offered; checkout stays monthly", () => {
		const [pro, ultra] = lineup;
		if (!pro || !ultra) throw new Error("lineup");
		expect(offersYearlyDiscount(pro)).toBe(true);
		expect(offersYearlyDiscount(ultra)).toBe(false);
		expect(planForInterval(pro, true)?.id).toBe("pro_v2_annual");
		expect(planForInterval(ultra, true)?.id).toBe("ultra");
		expect(seatPricePerMonth(pro, true)).toBe(16);
		expect(seatPricePerMonth(ultra, true)).toBe(200);
		expect(maxYearlyDiscount(lineup)).toBeCloseTo(0.2);
	});

	test("an organization on a retired plan of a family shows as that family", () => {
		expect(familyForPlan(lineup, "pro")).toMatchObject({
			family: { family: "pro" },
			interval: "month",
		});
		expect(familyForPlan(lineup, "pro_v2_annual")).toMatchObject({
			interval: "year",
			plan: { id: "pro_v2_annual" },
		});
		expect(familyForPlan(lineup, "enterprise")).toBeNull();
	});

	test("the lineup keeps license and retired plans and drops enterprise contracts", () => {
		const plans = catalogPlansFrom(
			[
				parentPlan("team", "team_seat", { self_serve: true, family: "team" }),
				seatLicense("team_seat", 60, "month", 72000),
				seatLicense("enterprise_seat", 400, "year", 0),
				parentPlan("enterprise_acme", "enterprise_seat", {}),
				{ id: "pro", name: "Pro", items: [] },
			],
			["pro"],
		);
		expect(plans.map((plan) => plan.id)).toEqual(["team", "team_seat", "pro"]);
	});

	test("Autumn's REST shape maps onto the catalog", () => {
		const [team] = planCatalogFromAutumn(
			[
				{
					id: "team_seat",
					name: "Team seat",
					price: { amount: 60, interval: "month" },
					items: [{ feature_id: "box_gb_minutes", included: 72000 }],
				},
				{
					id: "team",
					name: "Team",
					metadata: { self_serve: true, family: "team", display_order: 2 },
					licenses: [{ license_plan_id: "team_seat" }],
					items: [
						{
							feature_id: "box_gb_minutes",
							included: 0,
							price: { amount: 1, interval: "month", billing_units: 1000 },
						},
					],
				},
			].map(fromAutumnRest),
		);
		expect(team).toMatchObject({
			monthly: { id: "team", seatPrice: 60 },
			gbMinutesPerSeat: 72000,
			overagePerGbHour: 0.06,
		});
	});
});

describe("machine sizes", () => {
	test("small, medium and large are open to all; bigger sizes only when their feature is on", () => {
		expect(offeredMachineSizes([])).toEqual(["small", "medium", "large"]);
		expect(offeredMachineSizes(["2xlarge"])).toEqual([
			"small",
			"medium",
			"large",
			"2xlarge",
		]);
	});

	test("the default is medium when offered, else the smallest offered size", () => {
		expect(defaultMachineSize(["small", "medium", "large"])).toBe("medium");
		expect(defaultMachineSize(["large", "xlarge"])).toBe("large");
	});

	test("memory scales with vCPUs", () => {
		expect(machineSpec("small")).toEqual({ vcpus: 2, memoryGb: 4 });
		expect(machineSpec("2xlarge")).toEqual({ vcpus: 32, memoryGb: 64 });
	});
});

describe("seatPriceOf", () => {
	test("reads the seat interval from a license or from the seats feature of a retired plan", () => {
		const license = seatLicense("pro_seat_annual", 192, "year", 19200);
		const current = parentPlan("pro_v2_annual", "pro_seat_annual", {});
		const retired: AutumnCatalogPlan = {
			id: "pro_annual",
			name: "Pro (annual)",
			metadata: { family: "pro" },
			items: [{ featureId: "seats", price: { amount: 180, interval: "year" } }],
		};
		const plans = [license, current, retired];
		expect(seatPriceOf(current, plans)?.interval).toBe("year");
		expect(seatPriceOf(retired, plans)?.interval).toBe("year");
	});
});

describe("lineupRatePerGbHour", () => {
	test("is the GB-hour price every self-serve family charges", () => {
		expect(lineup.every((family) => family.overagePerGbHour === 0.06)).toBe(
			true,
		);
		expect(lineupRatePerGbHour(lineup)).toBe(0.06);
	});

	test("is null when the families disagree, so no family's price is shown as the list price", () => {
		const [pro, ultra] = lineup;
		if (!pro || !ultra) throw new Error("lineup has pro and ultra");
		expect(
			lineupRatePerGbHour([pro, { ...ultra, overagePerGbHour: 0.08 }]),
		).toBeNull();
	});

	test("ignores a family that does not sell GB-minutes, and is null with none that does", () => {
		const [pro, ultra] = lineup;
		if (!pro || !ultra) throw new Error("lineup has pro and ultra");
		expect(
			lineupRatePerGbHour([pro, { ...ultra, overagePerGbHour: null }]),
		).toBe(0.06);
		expect(
			lineupRatePerGbHour([{ ...pro, overagePerGbHour: null }]),
		).toBeNull();
		expect(lineupRatePerGbHour([])).toBeNull();
	});
});

describe("gbHourRatesOf", () => {
	const box = (interval: string, amount: number, billingUnits: number) => ({
		featureId: "box_gb_minutes",
		price: { amount, interval, billingUnits },
	});
	const plan = (...items: ReturnType<typeof box>[]): AutumnCatalogPlan => ({
		id: "team",
		name: "Team",
		items,
	});
	const row = (
		interval: string,
		billingMethod: string,
		amount: number | undefined,
		billingUnits: number,
		prepaidGrant = 0,
	) => ({
		includedGrant: 0,
		prepaidGrant,
		reset: { interval },
		price: { amount, billingUnits, billingMethod },
	});
	const catalogTeam = plan(box("month", 1, 1000), box("one_off", 0.06, 60));
	const customTeam = plan(box("month", 0.5, 1000), box("one_off", 0.04, 60));

	test("a catalog customer gets the catalog prices", () => {
		expect(
			gbHourRatesOf(
				{ breakdown: [row("month", "usage_based", 1, 1000)] },
				catalogTeam,
			),
		).toEqual({
			overagePerGbHour: 0.06,
			boughtPerGbHour: null,
			pack: { gbMinutes: 60, price: 0.06 },
		});
	});

	test("a custom-priced customer gets its own prices from its balance rows and plan version", () => {
		expect(
			gbHourRatesOf(
				{
					breakdown: [
						row("month", "usage_based", 0.5, 1000),
						row("one_off", "prepaid", 0.04, 60, 6000),
					],
				},
				customTeam,
			),
		).toEqual({
			overagePerGbHour: 0.03,
			boughtPerGbHour: 0.04,
			pack: { gbMinutes: 60, price: 0.04 },
		});
	});

	test("the balance row's price wins over the plan's", () => {
		expect(
			gbHourRatesOf(
				{ breakdown: [row("month", "usage_based", 0.5, 1000)] },
				catalogTeam,
			).overagePerGbHour,
		).toBe(0.03);
	});

	test("the next pack is the plan's price, not the price of credit bought earlier", () => {
		const rates = gbHourRatesOf(
			{
				breakdown: [
					row("one_off", "prepaid", 0.06, 60, 60_000),
					row("one_off", "prepaid", 0.04, 60, 6000),
				],
			},
			customTeam,
		);
		expect(rates.pack).toEqual({ gbMinutes: 60, price: 0.04 });
		expect(rates.boughtPerGbHour).toBeCloseTo((60 + 4) / 1100);
	});

	test("with no balance rows the plan prices it; with neither there is no price", () => {
		expect(gbHourRatesOf(undefined, customTeam).overagePerGbHour).toBe(0.03);
		expect(gbHourRatesOf(undefined, undefined)).toEqual({
			overagePerGbHour: null,
			boughtPerGbHour: null,
			pack: null,
		});
	});

	test("a pack is never the overage price", () => {
		expect(
			gbHourRatesOf(undefined, plan(box("one_off", 0.04, 60))).overagePerGbHour,
		).toBeNull();
	});

	test("a tiered price has no single rate", () => {
		expect(
			gbHourRatesOf(
				{
					breakdown: [
						row("month", "usage_based", undefined, 1000),
						row("one_off", "prepaid", undefined, 60, 6000),
					],
				},
				undefined,
			),
		).toMatchObject({ overagePerGbHour: null, boughtPerGbHour: null });
	});

	test("a bought row with nothing granted does not count", () => {
		expect(
			gbHourRatesOf(
				{
					breakdown: [
						row("one_off", "prepaid", undefined, 60),
						row("one_off", "prepaid", 0.04, 60, 6000),
					],
				},
				undefined,
			).boughtPerGbHour,
		).toBeCloseTo(0.04);
	});
});

describe("subscriptionIsYearly", () => {
	test("reads the billing interval first", () => {
		expect(subscriptionIsYearly({ billingInterval: "year" })).toBe(true);
		expect(subscriptionIsYearly({ billingInterval: "month" })).toBe(false);
	});

	test("falls back to the period length for rows without an interval", () => {
		const start = new Date("2026-01-01T00:00:00Z");
		expect(
			subscriptionIsYearly({
				periodStart: start,
				periodEnd: new Date("2027-01-01T00:00:00Z"),
			}),
		).toBe(true);
		expect(
			subscriptionIsYearly({
				periodStart: start,
				periodEnd: new Date("2026-02-01T00:00:00Z"),
			}),
		).toBe(false);
		expect(subscriptionIsYearly({})).toBeNull();
	});
});

describe("invoicePurchase", () => {
	const plans: AutumnCatalogPlan[] = [
		{
			...seatLicense("team_seat", 30, "month", 0),
			stripeProductId: "prod_seat",
		},
		{
			...parentPlan("team", "team_seat", { self_serve: true, family: "team" }),
			name: "Team",
			stripeProductId: "prod_team",
		},
		seatLicense("pro_seat", 20, "month", 0),
		{
			...parentPlan("pro_v2", "pro_seat", { self_serve: true, family: "pro" }),
			name: "Pro",
		},
		{
			id: "pro",
			name: "Pro (legacy)",
			metadata: { family: "pro" },
			stripeProductId: "prod_pro_legacy",
			items: [{ featureId: "seats", price: { amount: 20, interval: "month" } }],
		},
	];
	const seatPlanNames = seatProductPlanNames(plans);
	const instant = { start: 1_700_000_000, end: 1_700_000_000 };
	const month = { start: 1_700_000_000, end: 1_702_592_000 };
	type Line = InvoiceLines["lines"]["data"][number];
	const line = (product: string, fields: Partial<Line>): Line => ({
		amount: 0,
		quantity: 1,
		period: month,
		parent: { type: "subscription_item_details" },
		pricing: { price_details: { product } },
		...fields,
	});
	const invoice = (
		billing_reason: string,
		data: Line[],
		subscription = true,
	): InvoiceLines => ({
		billing_reason,
		parent: subscription ? { subscription_details: {} } : null,
		lines: { has_more: false, data },
	});
	const topUp = line("prod_credits", {
		amount: 600,
		quantity: 6,
		period: instant,
		parent: { type: "invoice_item_details" },
	});

	test("a subscription cycle names the plan and its seats, past a $0 metered line", () => {
		const cycle = invoice("subscription_cycle", [
			line("prod_seat", { amount: 27_000, quantity: 9 }),
			line("prod_credits", { amount: 0, quantity: 0 }),
		]);
		expect(invoicePurchase(cycle, seatPlanNames, "prod_credits")).toEqual({
			kind: "plan",
			planName: "Team",
			seats: 9,
		});
	});

	test("a renewal's negative Unused line does not count as seats", () => {
		const cycle = invoice("subscription_cycle", [
			line("prod_seat", { amount: -3_000, quantity: 1 }),
			line("prod_seat", { amount: 6_000, quantity: 2 }),
		]);
		expect(invoicePurchase(cycle, seatPlanNames, "prod_credits")).toEqual({
			kind: "plan",
			planName: "Team",
			seats: 2,
		});
	});

	test("a mid-period seat change is a seat change, not the plan", () => {
		const update = invoice("subscription_update", [
			line("prod_seat", { amount: -18_000, quantity: 5 }),
			line("prod_seat", { amount: 21_600, quantity: 6 }),
		]);
		expect(invoicePurchase(update, seatPlanNames, "prod_credits")).toEqual({
			kind: "seats",
		});
	});

	test("a seat change with no lines has no label", () => {
		const update = invoice("subscription_update", []);
		expect(invoicePurchase(update, seatPlanNames, "prod_credits")).toBeNull();
	});

	test("a subscription update with a line off the seat product has no label", () => {
		const update = invoice("subscription_update", [
			line("prod_seat", { amount: 6_000, quantity: 2 }),
			line("prod_other", { amount: 500 }),
		]);
		expect(invoicePurchase(update, seatPlanNames, "prod_credits")).toBeNull();
	});

	test("a manual seat change does not carry the seat count, so it has no label", () => {
		const seatChange = invoice("manual", [
			line("prod_seat", {
				amount: 1_500,
				parent: { type: "invoice_item_details" },
			}),
		]);
		expect(
			invoicePurchase(seatChange, seatPlanNames, "prod_credits"),
		).toBeNull();
	});

	test("a one-off GB-minutes invoice is a credit purchase", () => {
		const purchase = invoice("manual", [topUp], false);
		expect(invoicePurchase(purchase, seatPlanNames, "prod_credits")).toEqual({
			kind: "credits",
		});
	});

	test("without the credit product id a top-up has no label", () => {
		const purchase = invoice("manual", [topUp], false);
		expect(invoicePurchase(purchase, seatPlanNames, null)).toBeNull();
	});

	test("a legacy plan bills its seats on its own product", () => {
		const cycle = invoice("subscription_cycle", [
			line("prod_pro_legacy", { amount: 6_000, quantity: 3 }),
		]);
		expect(invoicePurchase(cycle, seatPlanNames, "prod_credits")).toEqual({
			kind: "plan",
			planName: "Pro",
			seats: 3,
		});
	});

	test("two seat counts on one invoice give no label", () => {
		const cycle = invoice("subscription_cycle", [
			line("prod_seat", { amount: 3_000, quantity: 1 }),
			line("prod_seat", { amount: 6_000, quantity: 2 }),
		]);
		expect(invoicePurchase(cycle, seatPlanNames, "prod_credits")).toBeNull();
	});

	test("a top-up beside another product has no label", () => {
		const mixed = invoice(
			"manual",
			[topUp, line("prod_other", { amount: 500, period: instant })],
			false,
		);
		expect(invoicePurchase(mixed, seatPlanNames, "prod_credits")).toBeNull();
	});
});
