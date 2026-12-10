import { describe, expect, test } from "bun:test";
import * as autumnBilling from "@superset/auth/billing";
import { stripeClient } from "@superset/auth/stripe";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";

const ORGANIZATION_ID = "a0000000-0000-4000-8000-000000000001";
let role: "owner" | "admin" | "member" | null = null;
let billingReads = 0;
let previews = 0;
let meteredLineAmount = 0;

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
			},
		],
	}),
	createPreview: async () => {
		previews += 1;
		return {
			amount_due: 24000,
			currency: "usd",
			next_payment_attempt: 1_797_580_800,
			period_end: 1_797_580_800,
			lines: {
				has_more: false,
				data: [
					{
						amount: 24000,
						parent: {
							subscription_item_details: { subscription_item: "si_seats" },
						},
					},
					{
						amount: meteredLineAmount,
						parent: {
							subscription_item_details: { subscription_item: "si_usage" },
						},
					},
				],
			},
		};
	},
});
stub(stripeClient.subscriptions, {
	list: async () => ({
		data: [
			{
				id: "sub_test",
				status: "active",
				cancel_at: null,
				cancel_at_period_end: false,
				schedule: null,
				items: {
					data: [
						{
							id: "si_seats",
							price: { recurring: { usage_type: "licensed" } },
						},
						{ id: "si_usage", price: { recurring: { usage_type: "metered" } } },
					],
				},
			},
		],
	}),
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

	test("before any usage, the renewal is the invoice's amount due plus usage", async () => {
		role = "admin";
		meteredLineAmount = 0;
		expect(await caller.billing.upcomingCharge()).toEqual({
			amountDue: 24000,
			currency: "usd",
			date: new Date(1_797_580_800_000),
			plusUsage: true,
		});
	});

	test("once usage is on the invoice, no amount is stated", async () => {
		role = "owner";
		meteredLineAmount = 360;
		expect(await caller.billing.upcomingCharge()).toBeNull();
	});
});
