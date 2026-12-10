import { authClient } from "@superset/auth/client";
import {
	type AutumnCatalogPlan,
	PLAN_METADATA,
	planCatalogFromAutumn,
} from "@superset/shared/billing";
import type { AppRouter } from "@superset/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import { mocked } from "storybook/test";
import { STORY_ORGANIZATION_ID, STORY_USER_ID } from "@/lib/storybook/fixtures";
import { PENDING } from "@/lib/storybook/trpc-react";

type Outputs = inferRouterOutputs<AppRouter>;
export type ActivePlan = Outputs["billing"]["activePlan"];
type Members = Outputs["organization"]["listMembers"];
type Organizations = Outputs["user"]["myOrganizations"];
export type BillingCloudUsage = Outputs["billing"]["cloudUsage"];
type BillingDetailsData = Outputs["billing"]["details"];
type Invoices = Outputs["billing"]["invoices"];
type UpcomingCharge = Outputs["billing"]["upcomingCharge"];

const GB_HOUR_PRICE = { amount: 0.06, interval: "month", billingUnits: 60 };
const GB_HOUR_PACK = { amount: 0.06, interval: "one_off", billingUnits: 60 };

function seatLicense(
	id: string,
	seatPrice: number,
	interval: "month" | "year",
	gbHoursPerSeat: number,
): AutumnCatalogPlan {
	return {
		id,
		name: id,
		price: { amount: seatPrice, interval },
		items: [{ featureId: "box_gb_minutes", included: gbHoursPerSeat * 60 }],
	};
}

function familyPlan(
	id: string,
	name: string,
	family: string,
	displayOrder: number,
	seats: { licensePlanId: string } | { price: number; interval: string },
	maxSeats?: number,
): AutumnCatalogPlan {
	return {
		id,
		name,
		metadata: {
			[PLAN_METADATA.selfServe]: true,
			[PLAN_METADATA.family]: family,
			[PLAN_METADATA.displayOrder]: displayOrder,
			...(maxSeats ? { [PLAN_METADATA.maxSeats]: maxSeats } : {}),
		},
		licenses: "licensePlanId" in seats ? [seats] : null,
		items: [
			...("price" in seats
				? [
						{
							featureId: "seats",
							price: { amount: seats.price, interval: seats.interval },
						},
					]
				: []),
			{ featureId: "box_gb_minutes", included: 0, price: GB_HOUR_PRICE },
			{ featureId: "box_gb_minutes", price: GB_HOUR_PACK },
		],
	};
}

/** Autumn's `/autumn/listPlans` lineup: Pro, Team and Ultra, each monthly and yearly. */
export const AUTUMN_PLANS: AutumnCatalogPlan[] = [
	familyPlan(
		"pro_monthly",
		"Pro",
		"pro",
		1,
		{ price: 20, interval: "month" },
		5,
	),
	familyPlan(
		"pro_yearly",
		"Pro",
		"pro",
		1,
		{ price: 192, interval: "year" },
		5,
	),
	seatLicense("team_seat_monthly", 60, "month", 1200),
	seatLicense("team_seat_yearly", 576, "year", 1200),
	familyPlan("team_monthly", "Team", "team", 2, {
		licensePlanId: "team_seat_monthly",
	}),
	familyPlan("team_yearly", "Team", "team", 2, {
		licensePlanId: "team_seat_yearly",
	}),
	seatLicense("ultra_seat_monthly", 200, "month", 4000),
	seatLicense("ultra_seat_yearly", 1920, "year", 4000),
	familyPlan("ultra_monthly", "Ultra", "ultra", 3, {
		licensePlanId: "ultra_seat_monthly",
	}),
	familyPlan("ultra_yearly", "Ultra", "ultra", 3, {
		licensePlanId: "ultra_seat_yearly",
	}),
];

export const CATALOG = planCatalogFromAutumn(AUTUMN_PLANS);

/** Answers `authClient.$fetch` for the story; returns the cleanup for `beforeEach`. */
export function answerAutumn(answers: Record<string, unknown>) {
	return () => {
		const $fetch = mocked(
			authClient.$fetch as unknown as (
				path: string,
			) => Promise<{ data: unknown; error: unknown }>,
		);
		$fetch.mockImplementation((path) => {
			if (answers[path] === PENDING) return new Promise(() => {});
			return Promise.resolve(
				path in answers
					? { data: answers[path], error: null }
					: { data: null, error: { status: 500, message: "Unavailable" } },
			);
		});
		return () => {
			$fetch.mockImplementation(async () => ({ data: null, error: null }));
		};
	};
}

export const LIST_PLANS = { "/autumn/listPlans": { list: AUTUMN_PLANS } };

export const ORGANIZATIONS = [
	{
		id: STORY_ORGANIZATION_ID,
		name: "Northwind Labs",
		slug: "northwind",
		logo: null,
		createdAt: new Date("2025-03-02T09:00:00.000Z"),
		metadata: null,
	},
	{
		id: "org_birchwood",
		name: "Birchwood Health",
		slug: "birchwood",
		logo: null,
		createdAt: new Date("2025-08-14T09:00:00.000Z"),
		metadata: null,
	},
] as unknown as Organizations;

const member = (
	id: string,
	userId: string,
	name: string,
	email: string,
	role: string,
) => ({
	id,
	role,
	createdAt: new Date("2025-03-02T09:00:00.000Z"),
	userId,
	user: { id: userId, name, email, image: null, deletionRequestedAt: null },
});

const TEAMMATES = [
	member(
		"member_2",
		"user_3b71d0",
		"Priya Natarajan",
		"priya@northwind.dev",
		"admin",
	),
	member("member_3", "user_9c04e2", "Sam Reyes", "sam@northwind.dev", "member"),
	member(
		"member_4",
		"user_51aa7f",
		"Theo Okafor",
		"theo@northwind.dev",
		"member",
	),
];

export const OWNER_MEMBERS: Members = [
	member("member_1", STORY_USER_ID, "Maya Chen", "maya@northwind.dev", "owner"),
	...TEAMMATES,
];

/** The story user is an admin, not an owner. */
export const ADMIN_MEMBERS: Members = OWNER_MEMBERS.map((item) =>
	item.userId === STORY_USER_ID ? { ...item, role: "admin" } : item,
);

export const MEMBER_MEMBERS: Members = [
	member(
		"member_1",
		STORY_USER_ID,
		"Maya Chen",
		"maya@northwind.dev",
		"member",
	),
	member(
		"member_5",
		"user_77e0b4",
		"Ines Duarte",
		"ines@northwind.dev",
		"owner",
	),
	...TEAMMATES,
];

const PERIOD_START = new Date("2026-11-18T08:00:00.000Z");
const PERIOD_END = new Date("2026-12-18T08:00:00.000Z");

export const FREE_PLAN = {
	organizationId: STORY_ORGANIZATION_ID,
	plan: "free",
	autumnPlanId: null,
	planTier: "free",
	status: null,
	cancelAt: null,
	scheduledPlanId: null,
	scheduledAt: null,
	periodStart: null,
	periodEnd: null,
	billingInterval: null,
	lapsed: false,
	paymentState: { kind: "ok" },
	seatLimit: null,
	scheduledSeatLimit: null,
	billingProvider: "autumn",
} as ActivePlan;

export const TEAM_PLAN = {
	...FREE_PLAN,
	plan: "pro",
	autumnPlanId: "team_monthly",
	planTier: "team",
	status: "active",
	periodStart: PERIOD_START,
	periodEnd: PERIOD_END,
	billingInterval: "month",
} as ActivePlan;

export const TEAM_YEARLY_PLAN = {
	...TEAM_PLAN,
	autumnPlanId: "team_yearly",
	periodEnd: new Date("2027-11-18T08:00:00.000Z"),
	billingInterval: "year",
} as ActivePlan;

/** Team, four seats a month at $60, before any cloud usage is billed. */
export const TEAM_UPCOMING_CHARGE: UpcomingCharge = {
	amountDue: 24000,
	currency: "usd",
	date: PERIOD_END,
	plusUsage: true,
};

/** A yearly plan prepays its cloud hours, so nothing is billed on top. */
export const TEAM_YEARLY_UPCOMING_CHARGE: UpcomingCharge = {
	amountDue: 230400,
	currency: "usd",
	date: new Date("2027-11-18T08:00:00.000Z"),
	plusUsage: false,
};

export const PRO_PLAN = {
	...TEAM_PLAN,
	autumnPlanId: "pro_monthly",
	planTier: "pro",
} as ActivePlan;

export const BILLING_CLOUD_USAGE = {
	includedGbMinutes: 4800 * 60,
	usedGbMinutes: 1052.9 * 60,
	overageGbMinutes: 0,
	prepaidGbMinutes: 0,
	bought: null,
	freeCredits: null,
	seats: 4,
	overageLimit: { type: "absolute", gbMinutes: 5000 * 60 },
	limitReached: false,
	autoTopup: null,
	resetsAt: PERIOD_END.toISOString(),
	overagePerGbHour: 0.06,
	boughtPerGbHour: null,
	pack: { gbMinutes: 60, price: 0.06 },
	remainingGbMinutes: 3747.1 * 60,
	creditsUsd: {
		allowanceAndCreditsRemainingUsd: 224.83,
		purchasePresetsUsd: [30, 60, 150, 300],
		purchaseMinUsd: 6,
		purchaseMaxUsd: 1800,
		autoTopupThresholdMinUsd: 0.06,
		autoTopupThresholdMaxUsd: 6000,
		autoTopupDefaultUsd: { thresholdUsd: 6, amountUsd: 60 },
		autoTopup: null,
	},
} satisfies BillingCloudUsage;

/** 500 bought GB-hours ($30) not used yet, and auto top-up on at 250 GB-hours. */
export const TOPPED_UP_CLOUD_USAGE = {
	...BILLING_CLOUD_USAGE,
	prepaidGbMinutes: 500 * 60,
	bought: {
		grantedGbMinutes: 500 * 60,
		remainingGbMinutes: 500 * 60,
		remainingUsd: 30,
	},
	autoTopup: {
		enabled: true,
		thresholdGbMinutes: 250 * 60,
		quantityGbMinutes: 1000 * 60,
	},
	remainingGbMinutes: 4247.1 * 60,
	creditsUsd: {
		...BILLING_CLOUD_USAGE.creditsUsd,
		allowanceAndCreditsRemainingUsd: 254.83,
		autoTopup: { enabled: true, thresholdUsd: 15, amountUsd: 60 },
	},
} satisfies BillingCloudUsage;

/** The whole allowance used, no overage allowed and no credits bought. */
export const USED_UP_CLOUD_USAGE = {
	...BILLING_CLOUD_USAGE,
	usedGbMinutes: 4800 * 60,
	overageLimit: { type: "absolute", gbMinutes: 0 },
	limitReached: true,
	remainingGbMinutes: 0,
	creditsUsd: {
		...BILLING_CLOUD_USAGE.creditsUsd,
		allowanceAndCreditsRemainingUsd: 0,
	},
} satisfies BillingCloudUsage;

/** Pro sells no credit pack. */
export const PRO_USED_UP_CLOUD_USAGE = {
	...USED_UP_CLOUD_USAGE,
	pack: null,
	creditsUsd: null,
} satisfies BillingCloudUsage;

export const BILLING_DETAILS = {
	name: "Northwind Labs",
	email: "billing@example.com",
	address: {
		line1: "100 Example Street",
		line2: null,
		city: "Springfield",
		state: "CA",
		postalCode: "94000",
		country: "US",
	},
	paymentMethod: { type: "card", brand: "visa", last4: "4242" },
	taxId: null,
} as BillingDetailsData;

export const INVOICES = [
	{
		id: "in_fixture_1",
		date: PERIOD_START.getTime() / 1000,
		status: "open",
		isUnpaid: true,
		amountPaid: 0,
		amountDue: 12_000,
		currency: "usd",
		hostedInvoiceUrl: "https://example.com/invoice",
		dueDate: null,
	},
] as Invoices;

/** Answers `billing.creditQuote` as the server does for the $0.06 pack of 60 GB-minutes. */
export function answerCreditQuote(input: unknown) {
	const { usd } = input as { usd: number };
	const price = Math.round(Math.floor(usd / 0.06 + 1e-9) * 6) / 100;
	return {
		purchaseUsd: price >= 6 && price <= 1800 ? price : null,
		thresholdUsd: price >= 0.06 && price <= 6000 ? price : null,
	};
}
