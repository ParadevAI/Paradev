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

type Outputs = inferRouterOutputs<AppRouter>;
export type ActivePlan = Outputs["billing"]["activePlan"];
type Members = Outputs["organization"]["listMembers"];
type Organizations = Outputs["user"]["myOrganizations"];
export type BillingCloudUsage = Outputs["billing"]["cloudUsage"];
type BillingDetailsData = Outputs["billing"]["details"];
type Invoices = Outputs["billing"]["invoices"];

const GB_HOUR_PRICE = { amount: 0.06, interval: "month", billingUnits: 60 };
const GB_HOUR_PACK = { amount: 6, interval: "one_off", billingUnits: 6000 };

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
		$fetch.mockImplementation(async (path) =>
			path in answers
				? { data: answers[path], error: null }
				: { data: null, error: { status: 500, message: "Unavailable" } },
		);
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
	pack: { gbMinutes: 6000, price: 6 },
} as BillingCloudUsage;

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
