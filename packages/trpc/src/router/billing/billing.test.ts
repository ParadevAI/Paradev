import { describe, expect, test } from "bun:test";
import * as autumnBilling from "@superset/auth/billing";
import { stripeClient } from "@superset/auth/stripe";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";

const ORGANIZATION_ID = "a0000000-0000-4000-8000-000000000001";
let role: "owner" | "admin" | "member" | null = null;
let billingReads = 0;
let previews = 0;

const RENEWAL = 1_797_580_800;
const NEXT_MONTH = 1_795_000_000;
const SEATS = {
	id: "si_seats",
	current_period_end: RENEWAL,
	price: { recurring: { usage_type: "licensed" } },
};
const USAGE = {
	id: "si_usage",
	current_period_end: NEXT_MONTH,
	price: { recurring: { usage_type: "metered" } },
};

function liveSubscription(
	changes: Record<string, unknown> = {},
	items: unknown[] = [SEATS, USAGE],
) {
	return {
		id: "sub_0",
		status: "active",
		cancel_at: null,
		cancel_at_period_end: false,
		schedule: null,
		items: { data: items },
		...changes,
	};
}

function line(
	item: string,
	amount: number,
	periodStart: number,
	proration = false,
) {
	return {
		amount,
		period: { start: periodStart },
		parent: {
			subscription_item_details: { subscription_item: item, proration },
		},
	};
}

function invoice(amountDue: number, lines: unknown[], startingBalance = 0) {
	return {
		amount_due: amountDue,
		starting_balance: startingBalance,
		currency: "usd",
		lines: { has_more: false, data: lines },
	};
}

const SEAT_RENEWAL = invoice(24000, [
	line("si_seats", 24000, RENEWAL),
	line("si_usage", 0, NEXT_MONTH),
]);

let liveRows = 1;
let subscription: unknown = liveSubscription();
let preview: unknown = SEAT_RENEWAL;

stub(db.query.members, {
	findFirst: async () => (role ? { role } : undefined),
});
stub(db.query.organizations, {
	findFirst: async () => ({ stripeCustomerId: "cus_test" }),
});
stub(stripeClient.invoices, {
	list: async () => ({
		data: [
			{
				id: "in_test",
				created: 1_700_000_000,
				status: "open",
				amount_paid: 0,
				amount_due: 2000,
				amount_remaining: 2000,
				currency: "usd",
				hosted_invoice_url: "https://invoice.example.com/in_test",
				due_date: null,
				billing_reason: "manual",
				lines: { has_more: false, data: [] },
			},
		],
	}),
	createPreview: async () => {
		previews += 1;
		if (preview instanceof Error) throw preview;
		return preview;
	},
});
stub(stripeClient.subscriptions, {
	retrieve: async () => subscription,
});
stub(db.query.subscriptions, {
	findMany: async () =>
		Array.from({ length: liveRows }, (_, index) => ({
			stripeSubscriptionId: `sub_${index}`,
		})),
});
stub(autumnBilling, {
	organizationBilling: async () => {
		billingReads += 1;
		return { cloudUsage: { usedGbMinutes: 60 } };
	},
});

const { billingRouter } = await import("./billing");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const caller = createCallerFactory(
	createTRPCRouter({ billing: billingRouter }),
)(
	createTRPCContext({
		session: {
			user: { id: "user-1", email: "user@example.com" },
			session: { activeOrganizationId: ORGANIZATION_ID },
		} as never,
		auth: {} as never,
		headers: new Headers(),
		sandboxCaller: null,
	}),
);

describe("billing.cloudUsage", () => {
	test("a member gets none of the organization's cloud usage, and billing is not read", async () => {
		role = "member";
		billingReads = 0;
		expect(await caller.billing.cloudUsage()).toBeNull();
		expect(billingReads).toBe(0);
	});

	test("someone outside the organization is FORBIDDEN", async () => {
		role = null;
		await expect(caller.billing.cloudUsage()).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
	});
});

describe("billing.invoices", () => {
	test("only an owner gets the hosted invoice link", async () => {
		role = "member";
		const [forMember] = await caller.billing.invoices();
		expect(forMember?.hostedInvoiceUrl).toBeNull();
		expect(forMember?.amountDue).toBe(2000);

		role = "owner";
		const [forOwner] = await caller.billing.invoices();
		expect(forOwner?.hostedInvoiceUrl).toBe(
			"https://invoice.example.com/in_test",
		);
	});
});

describe("billing.upcomingCharge", () => {
	test("a member gets no amount, and Stripe is not asked", async () => {
		role = "member";
		previews = 0;
		expect(await caller.billing.upcomingCharge()).toBeNull();
		expect(previews).toBe(0);
	});

	const cases: {
		name: string;
		rows?: number;
		subscription?: unknown;
		preview?: unknown;
		expected: Awaited<ReturnType<typeof caller.billing.upcomingCharge>>;
	}[] = [
		{
			name: "monthly seats before any usage: amount plus usage",
			expected: {
				amountDue: 24000,
				currency: "usd",
				date: new Date(RENEWAL * 1000),
				plusUsage: true,
			},
		},
		{
			name: "no metered item: the whole amount",
			subscription: liveSubscription({}, [SEATS]),
			preview: invoice(24000, [line("si_seats", 24000, RENEWAL)]),
			expected: {
				amountDue: 24000,
				currency: "usd",
				date: new Date(RENEWAL * 1000),
				plusUsage: false,
			},
		},
		{
			name: "annual seats with monthly usage: next invoice is usage only",
			preview: invoice(0, [line("si_usage", 0, NEXT_MONTH)]),
			expected: null,
		},
		{
			name: "usage already on the invoice",
			preview: invoice(24360, [
				line("si_seats", 24000, RENEWAL),
				line("si_usage", 360, NEXT_MONTH),
			]),
			expected: null,
		},
		{
			name: "pending proration line",
			preview: invoice(26000, [
				line("si_seats", 24000, RENEWAL),
				line("si_seats", 2000, NEXT_MONTH, true),
				line("si_usage", 0, NEXT_MONTH),
			]),
			expected: null,
		},
		{
			name: "customer credit balance",
			preview: invoice(
				20000,
				[line("si_seats", 24000, RENEWAL), line("si_usage", 0, NEXT_MONTH)],
				-4000,
			),
			expected: null,
		},
		{
			name: "cancel_at",
			subscription: liveSubscription({ cancel_at: RENEWAL }),
			expected: null,
		},
		{
			name: "cancel_at_period_end",
			subscription: liveSubscription({ cancel_at_period_end: true }),
			expected: null,
		},
		{
			name: "schedule",
			subscription: liveSubscription({ schedule: "sub_sched_test" }),
			expected: null,
		},
		{
			name: "past_due",
			subscription: liveSubscription({ status: "past_due" }),
			expected: null,
		},
		{ name: "two live subscriptions", rows: 2, expected: null },
		{
			name: "preview error",
			preview: new Error("Stripe down"),
			expected: null,
		},
	];

	for (const testCase of cases) {
		test(testCase.name, async () => {
			role = "admin";
			liveRows = testCase.rows ?? 1;
			subscription = testCase.subscription ?? liveSubscription();
			preview = testCase.preview ?? SEAT_RENEWAL;
			expect(await caller.billing.upcomingCharge()).toEqual(testCase.expected);
		});
	}
});
