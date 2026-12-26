import { describe, expect, test } from "bun:test";
import { billingFromCustomer } from "./billing-state";

const NOW = Date.UTC(2026, 9, 13);
const DAY = 24 * 60 * 60 * 1000;

type Customer = Parameters<typeof billingFromCustomer>[0];

function customer(overrides: {
	flags?: Customer["flags"];
	subscription?: Partial<Customer["subscriptions"][number]>;
	invoices?: Customer["invoices"];
}): Customer {
	return {
		flags: overrides.flags ?? {},
		subscriptions: overrides.subscription
			? [
					{
						id: "sub_a",
						planId: "pro",
						autoEnable: false,
						addOn: false,
						status: "active",
						pastDue: false,
						canceledAt: null,
						expiresAt: null,
						trialEndsAt: null,
						startedAt: NOW - 40 * DAY,
						currentPeriodStart: NOW - 10 * DAY,
						currentPeriodEnd: NOW + 20 * DAY,
						quantity: 1,
						plan: seatPricedPlan("month"),
						...overrides.subscription,
					} as Customer["subscriptions"][number],
				]
			: [],
		invoices: overrides.invoices ?? [],
		balances: {},
	} as Customer;
}

function seatPricedPlan(interval: "month" | "year") {
	return {
		price: null,
		items: [
			{ featureId: "box_gb_minutes", price: { interval: "month" } },
			{ featureId: "seats", price: { interval } },
			{ featureId: "pro_access", price: null },
		],
	};
}

const pro = { pro_access: { planId: "pro" } } as unknown as Customer["flags"];

function invoice(status: string, total = 40) {
	return {
		planIds: ["pro"],
		stripeId: "in_1",
		processorType: "stripe",
		status,
		total,
		currency: "usd",
		createdAt: NOW - DAY,
		hostedInvoiceUrl: "https://invoice.stripe.com/i/1",
	} as unknown as NonNullable<Customer["invoices"]>[number];
}

describe("activePlan read from Autumn keeps the shape released clients read", () => {
	test("an active monthly Pro org", () => {
		expect(
			billingFromCustomer(customer({ flags: pro, subscription: {} }), NOW),
		).toEqual({
			tier: "pro",
			autumnPlanId: "pro",
			status: "active",
			cancelAt: null,
			scheduledPlanId: null,
			scheduledAt: null,
			periodStart: new Date(NOW - 10 * DAY).toISOString(),
			startedAt: new Date(NOW - 40 * DAY).toISOString(),
			periodEnd: new Date(NOW + 20 * DAY).toISOString(),
			billingInterval: "month",
			lapsed: false,
			paymentState: { kind: "ok" },
			cloudUsage: null,
			planTier: "pro",
			cloudAccess: false,
			gatedMachineSizes: [],
			environmentLimit: null,
			workspaceDriveGb: null,
			seatLimit: null,
			scheduledSeatLimit: null,
		});
	});

	test("an annual Pro org reads its interval from the seat price", () => {
		const billing = billingFromCustomer(
			customer({
				flags: pro,
				subscription: { plan: seatPricedPlan("year") } as never,
			}),
			NOW,
		);
		expect(billing.billingInterval).toBe("year");
	});

	test("a seat change scheduled for renewal is not a cancellation", () => {
		const source = customer({
			flags: pro,
			subscription: { expiresAt: NOW + 20 * DAY },
		});
		const active = source.subscriptions[0];
		if (!active) throw new Error("Missing fixture subscription");
		source.subscriptions.unshift({
			...active,
			status: "scheduled",
			expiresAt: null,
			startedAt: NOW + 20 * DAY,
		} as never);
		const billing = billingFromCustomer(source, NOW);
		expect(billing.cancelAt).toBeNull();
		expect(billing.periodEnd).toBe(new Date(NOW + 20 * DAY).toISOString());
		source.subscriptions.shift();
		expect(billingFromCustomer(source, NOW).cancelAt).toBe(
			new Date(NOW + 20 * DAY).toISOString(),
		);
	});

	test("a downgrade scheduled for renewal names the next plan instead of a cancellation", () => {
		const source = customer({
			flags: pro,
			subscription: { planId: "pro", expiresAt: NOW + 20 * DAY },
		});
		const active = source.subscriptions[0];
		if (!active) throw new Error("Missing fixture subscription");
		source.subscriptions.push({
			...active,
			planId: "pro_v2",
			status: "scheduled",
			expiresAt: null,
			startedAt: NOW + 20 * DAY,
		} as never);
		const billing = billingFromCustomer(source, NOW);
		expect(billing.cancelAt).toBeNull();
		expect(billing.scheduledPlanId).toBe("pro_v2");
		expect(billing.scheduledAt).toBe(new Date(NOW + 20 * DAY).toISOString());
	});

	test("the plan tier is the plan's family, else the entitlement tier", () => {
		const tierFor = (metadata: Record<string, unknown>) =>
			billingFromCustomer(
				customer({
					flags: pro,
					subscription: {
						plan: { ...seatPricedPlan("month"), metadata } as never,
					},
				}),
				NOW,
			).planTier;
		expect(tierFor({ family: "team" })).toBe("team");
		expect(tierFor({})).toBe("pro");
		expect(billingFromCustomer(customer({}), NOW).planTier).toBe("free");
	});

	test("a yearly seat license reads as yearly and renews on its anniversary", () => {
		const billing = billingFromCustomer(
			customer({
				flags: pro,
				subscription: {
					plan: { price: null, items: [] } as never,
					startedAt: NOW - 40 * DAY,
				},
			}),
			NOW,
			"year",
		);
		expect(billing.billingInterval).toBe("year");
		expect(billing.periodEnd).toBe(
			new Date(NOW - 40 * DAY + 365 * DAY).toISOString(),
		);
	});

	test("a paid tier with no matching subscription still reads as active for released desktops", () => {
		expect(billingFromCustomer(customer({ flags: pro }), NOW).status).toBe(
			"active",
		);
	});

	test("a pending cancel shows its end date as cancelAt", () => {
		const billing = billingFromCustomer(
			customer({ flags: pro, subscription: { expiresAt: NOW + 20 * DAY } }),
			NOW,
		);
		expect(billing.cancelAt).toBe(new Date(NOW + 20 * DAY).toISOString());
	});

	test("a trial reads as trialing, a failing payment as past_due with its invoice", () => {
		expect(
			billingFromCustomer(
				customer({ flags: pro, subscription: { trialEndsAt: NOW + DAY } }),
				NOW,
			).status,
		).toBe("trialing");
		expect(
			billingFromCustomer(
				customer({
					flags: pro,
					subscription: { pastDue: true },
					invoices: [invoice("open")],
				}),
				NOW,
			),
		).toMatchObject({
			status: "past_due",
			paymentState: {
				kind: "past_due",
				amountDue: 40,
				currency: "usd",
				hostedInvoiceUrl: "https://invoice.stripe.com/i/1",
			},
		});
	});

	test("a free org with an unpaid invoice lapsed; one that never paid did not", () => {
		expect(
			billingFromCustomer(
				customer({ invoices: [invoice("uncollectible")] }),
				NOW,
			),
		).toMatchObject({
			tier: "free",
			status: null,
			lapsed: true,
			paymentState: { kind: "ended_unpaid" },
		});
		expect(
			billingFromCustomer(customer({ invoices: [invoice("paid")] }), NOW),
		).toMatchObject({ lapsed: false, paymentState: { kind: "ok" } });
	});
});

describe("environment limit", () => {
	test("a free organization without an environments grant gets none", () => {
		expect(billingFromCustomer(customer({}), NOW).environmentLimit).toBe(0);
	});

	test("a paid plan without the feature leaves the limit to the default", () => {
		expect(
			billingFromCustomer(customer({ flags: pro, subscription: {} }), NOW)
				.environmentLimit,
		).toBeNull();
	});
});

const CATALOG_TEAM = [
	{ amount: 1, interval: "month", billingUnits: 1000 },
	{ amount: 0.06, interval: "one_off", billingUnits: 60 },
];
const CUSTOM_TEAM = [
	{ amount: 0.5, interval: "month", billingUnits: 1000 },
	{ amount: 0.04, interval: "one_off", billingUnits: 60 },
];

function pricedCustomer(
	prices: { amount: number; interval: string; billingUnits: number }[],
) {
	const source = customer({
		flags: pro,
		subscription: {
			plan: {
				items: prices.map((price) => ({ featureId: "box_gb_minutes", price })),
			},
		} as never,
	});
	source.balances = {
		box_gb_minutes: {
			granted: 0,
			remaining: 0,
			usage: 0,
			unlimited: false,
			breakdown: prices.map((price) => ({
				includedGrant: price.interval === "month" ? 60000 : 0,
				prepaidGrant: price.interval === "month" ? 0 : 6000,
				remaining: 0,
				usage: 0,
				reset: { interval: price.interval },
				price: {
					amount: price.amount,
					billingUnits: price.billingUnits,
					billingMethod: price.interval === "month" ? "usage_based" : "prepaid",
				},
			})),
		},
	} as never;
	return source;
}

test.each([
	["the catalog", CATALOG_TEAM, 0.06, 0.06],
	["its own custom version", CUSTOM_TEAM, 0.03, 0.04],
] as const)("a customer on %s gets its own GB-hour prices", (_, prices, overage, pack) => {
	const usage = billingFromCustomer(
		pricedCustomer([...prices]),
		NOW,
	).cloudUsage;
	expect(usage?.overagePerGbHour).toBeCloseTo(overage);
	expect(usage?.boughtPerGbHour).toBeCloseTo(pack);
	expect(usage?.pack).toEqual({ gbMinutes: 60, price: pack });
});

test("a plan with a pack but no monthly price has no overage rate", () => {
	const source = pricedCustomer([
		CUSTOM_TEAM[1] as (typeof CUSTOM_TEAM)[number],
	]);
	expect(billingFromCustomer(source, NOW).cloudUsage).toMatchObject({
		overagePerGbHour: null,
		pack: { gbMinutes: 60, price: 0.04 },
	});
});

test.each([
	[
		"the paid plan's seat licenses",
		{
			licenses: [
				{ parentPlanId: "pro", granted: 3 },
				{ parentPlanId: "team", granted: 9 },
			],
			balances: {},
		},
		3,
	],
	["the seats feature", { balances: { seats: { granted: 4 } } }, 4],
	["no seat count", { balances: {} }, null],
] as const)("cloud usage counts seats from %s", (_, seats, expected) => {
	const source = customer({ flags: pro, subscription: {} });
	Object.assign(source, seats);
	source.balances = {
		...source.balances,
		box_gb_minutes: { granted: 0, remaining: 0, usage: 0, unlimited: false },
	} as never;
	expect(billingFromCustomer(source, NOW).cloudUsage?.seats).toBe(expected);
});

describe("seat limit", () => {
	const capped = {
		...seatPricedPlan("month"),
		metadata: { family: "pro", max_seats: 5 },
	};

	test("a paid plan reads its cap from plan metadata", () => {
		expect(
			billingFromCustomer(
				customer({ flags: pro, subscription: { plan: capped } as never }),
				NOW,
			).seatLimit,
		).toBe(5);
	});

	test("a customer override raises the plan's cap", () => {
		expect(
			billingFromCustomer(
				{
					...customer({ flags: pro, subscription: { plan: capped } as never }),
					metadata: { max_seats: 20 },
				},
				NOW,
			).seatLimit,
		).toBe(20);
	});

	test("a paid plan without a declared cap has no cap", () => {
		expect(
			billingFromCustomer(customer({ flags: pro, subscription: {} }), NOW)
				.seatLimit,
		).toBeNull();
	});

	test("a free organization has no paid cap", () => {
		expect(
			billingFromCustomer({ ...customer({}), metadata: { max_seats: 20 } }, NOW)
				.seatLimit,
		).toBeNull();
	});

	test("a scheduled switch reads the next plan's cap", () => {
		const source = customer({
			flags: { pro_access: { planId: "team" } } as never,
			subscription: {
				planId: "team",
				plan: {
					...seatPricedPlan("month"),
					metadata: { family: "team", max_seats: 2147483647 },
				},
			} as never,
		});
		source.subscriptions.push({
			...source.subscriptions[0],
			id: "sub_b",
			planId: "pro",
			status: "scheduled",
			startedAt: NOW + 20 * DAY,
			plan: capped,
		} as never);
		const billing = billingFromCustomer(source, NOW);
		expect(billing.seatLimit).toBeNull();
		expect(billing.scheduledSeatLimit).toBe(5);
	});
});
