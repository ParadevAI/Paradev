import { describe, expect, test } from "bun:test";
import * as autumnBilling from "@superset/auth/billing";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";

const ORGANIZATION_ID = "a0000000-0000-4000-8000-000000000001";
let role: "owner" | "admin" | "member" | null = null;
let billingReads = 0;

stub(db.query.members, {
	findFirst: async () => (role ? { role } : undefined),
});
stub(db.query.organizations, {
	findFirst: async () => ({ stripeCustomerId: "cus_test" }),
});
stub(autumnBilling, {
	organizationBilling: async () => {
		billingReads += 1;
		return { cloudUsage: { usedGbMinutes: 60 } };
	},
});

const { billingRouter, toInvoiceRows } = await import("./billing");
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

describe("toInvoiceRows", () => {
	const plans = [{ id: "pro_annual", name: "Pro (annual)", items: [] }];
	const invoice = {
		stripeId: "in_test",
		planIds: ["pro_annual"],
		status: "paid",
		total: 360,
		amountPaid: 360,
		currency: "usd",
		createdAt: 1_700_000_000_000,
		hostedInvoiceUrl: "https://invoice.example.com/in_test",
		items: [{ featureId: null }],
	};
	const credits = { featureId: "box_gb_minutes" };
	const rows = (overrides: object, includeHostedUrl = true) =>
		toInvoiceRows([{ ...invoice, ...overrides } as never], plans, {
			includeHostedUrl,
			since: new Date(0),
		});
	const row = (expected: object) => [
		{
			id: "in_test",
			date: 1_700_000_000,
			isUnpaid: false,
			amountDue: 0,
			purchase: null,
			description: "Pro (annual)",
			hostedInvoiceUrl: "https://invoice.example.com/in_test",
			...expected,
		},
	];

	test.each([
		["plan renewal", {}, row({ total: 36_000, amountPaid: 36_000 })],
		[
			"credit invoice",
			{ total: -189.53, amountPaid: 0 },
			row({ total: -18_953, amountPaid: 0 }),
		],
		["$0 invoice", { total: 0, amountPaid: 0 }, row({ total: 0 })],
		[
			"credit pack",
			{ total: 60, amountPaid: 60, items: [credits] },
			row({ total: 6_000, purchase: { kind: "credits" }, description: null }),
		],
		[
			"renewal with a GB-minutes item",
			{ items: [{ ...credits, quantity: 0 }, { featureId: null }] },
			row({ total: 36_000 }),
		],
		[
			"open invoice",
			{ status: "open", total: 60, amountPaid: 0 },
			row({ isUnpaid: true, amountDue: 6_000, total: 6_000 }),
		],
		["void invoice", { status: "void" }, []],
		["draft invoice", { status: "draft" }, []],
		[
			"unknown plan",
			{ planIds: ["enterprise_custom"] },
			row({ description: null }),
		],
	])("%s", (_, overrides, expected) => {
		expect(rows(overrides)).toMatchObject(expected);
	});

	test("only an owner gets the hosted invoice link", () => {
		expect(rows({}, false)).toMatchObject(row({ hostedInvoiceUrl: null }));
	});
});
