import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import * as billing from "@superset/auth/billing";
import { stripeClient } from "@superset/auth/stripe";
import { db, dbWs } from "@superset/db/client";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { setTestEnv } from "../../../test/env";
import { stub } from "../../../test/stub";
import * as meter from "../../router/cloud-workspace/meter";
import * as pageStore from "../page-store";

interface FakeOrganization {
	id: string;
	memberIds: string[];
	stripeCustomerId: string | null;
	subscription?: { stripeSubscriptionId: string; plan: string };
}

interface FakeCustomer {
	deleted: boolean;
	activeSubscriptionIds: string[];
	charges: Array<{ status: string; refunded?: boolean }>;
	email?: string;
	paymentMethods?: Array<{
		id: string;
		email: string | null;
		alreadyDetached?: boolean;
	}>;
	subscriptions?: Array<{
		id: string;
		userId: string;
		defaultPaymentMethod: string | null;
	}>;
}

const USER_ID = "user-1";
const USER_EMAIL = "Person@Example.com";

let organizations: FakeOrganization[] = [];
let customers: Map<string, FakeCustomer>;
let log: string[] = [];
let posthogResponse: () => Response;
let posthogRequests: Array<{ url: string; init: RequestInit }> = [];
let failCustomerDelete: Error | null = null;
let failPageStoragePurge: Error | null = null;
let billingRecipients: Array<{ id: string; email: string; role: string }> = [];

const dialect = new PgDialect();
const firstParam = (condition: SQL) =>
	dialect.sqlToQuery(condition).params[0] as string;
const organizationById = (id: string) => {
	const organization = organizations.find((org) => org.id === id);
	if (!organization) throw new Error(`no fake organization ${id}`);
	return organization;
};
const customerById = (id: string) => {
	const customer = customers.get(id);
	if (!customer) throw new Error(`no fake customer ${id}`);
	return customer;
};
const missing = (message: string) =>
	Object.assign(new Error(message), { code: "resource_missing" });
const liveCustomerById = (id: string) => {
	const customer = customerById(id);
	if (customer.deleted) throw missing(`No such customer: '${id}'`);
	return customer;
};
const pages = <T>(items: T[]) => ({
	data: items,
	async *[Symbol.asyncIterator]() {
		yield* items;
	},
});

setTestEnv({
	POSTHOG_API_HOST: "https://posthog.test",
	POSTHOG_PROJECT_ID: "264803",
	POSTHOG_API_KEY: "phx_test",
});

const tx = {
	delete: () => ({ where: async () => {} }),
	update: () => ({ set: () => ({ where: async () => {} }) }),
};

stub(meter, {
	settleOrganizationNow: async (organizationId: string) => {
		log.push(`settle ${organizationId}`);
	},
});
stub(db.query.members, {
	findMany: async () =>
		organizations
			.filter((org) => org.memberIds.includes(USER_ID))
			.map((org) => ({ organizationId: org.id, userId: USER_ID })),
});
stub(db.query.users, {
	findFirst: async () => ({ email: USER_EMAIL }),
});
stub(billing, {
	getOrganizationBillingRecipients: async () => billingRecipients,
});
stub(db.query.subscriptions, {
	findFirst: async ({ where }: { where: SQL }) => {
		const subscription = organizationById(firstParam(where)).subscription;
		return subscription && { ...subscription, status: "active" };
	},
});
stub(db.query.organizations, {
	findFirst: async ({ where }: { where: SQL }) => {
		const organization = organizationById(firstParam(where));
		return {
			id: organization.id,
			stripeCustomerId: organization.stripeCustomerId,
		};
	},
});
stub(db, {
	select: () => ({
		from: () => ({
			where: async (condition: SQL) => [
				{
					value: organizationById(firstParam(condition)).memberIds.length - 1,
				},
			],
		}),
	}),
	delete: () => ({
		where: async (condition: SQL) => {
			log.push(`organization.delete ${firstParam(condition)}`);
		},
	}),
});
stub(dbWs, {
	transaction: async (run: (transaction: typeof tx) => Promise<void>) => {
		await run(tx);
		log.push("tombstone");
	},
});

stub(pageStore, {
	purgePageStorageForUser: async (userId: string) => {
		log.push(`page-storage.purge ${userId}`);
		if (failPageStoragePurge) throw failPageStoragePurge;
		return { pages: 0, cleared: 0 };
	},
});

stub(stripeClient.subscriptions, {
	retrieve: async () => ({ items: { data: [{ id: "si_1" }] } }),
	update: async (
		id: string,
		params: { items: Array<{ quantity: number }> },
	) => {
		log.push(`subscription.update ${id} ${params.items[0]?.quantity}`);
	},
	list: ({ customer, status }: { customer: string; status: string }) => {
		const fake = customerById(customer);
		if (status === "active") {
			return pages(fake.activeSubscriptionIds.map((id) => ({ id })));
		}
		return pages(
			(fake.subscriptions ?? []).map((subscription) => ({
				id: subscription.id,
				metadata: { userId: subscription.userId },
				default_payment_method: subscription.defaultPaymentMethod,
			})),
		);
	},
	cancel: async (id: string) => {
		log.push(`subscription.cancel ${id}`);
	},
});
stub(stripeClient.charges, {
	list: ({ customer }: { customer: string }) => {
		log.push(`charges.list ${customer}`);
		const { charges } = customerById(customer);
		return (async function* () {
			yield* charges;
		})();
	},
});
stub(stripeClient.customers, {
	del: async (id: string) => {
		if (failCustomerDelete) throw failCustomerDelete;
		const customer = customerById(id);
		if (customer.deleted) {
			throw Object.assign(new Error(`No such customer: '${id}'`), {
				code: "resource_missing",
			});
		}
		customer.deleted = true;
		log.push(`customer.delete ${id}`);
	},
	retrieve: async (id: string) => {
		const customer = customerById(id);
		if (customer.deleted) return { id, deleted: true };
		return { id, email: customer.email ?? null };
	},
	update: async (id: string, params: Record<string, string>) => {
		const customer = liveCustomerById(id);
		if ("email" in params) customer.email = params.email;
		log.push(`customer.update ${id} ${JSON.stringify(params)}`);
	},
	listPaymentMethods: (id: string) => {
		const customer = liveCustomerById(id);
		return pages(
			(customer.paymentMethods ?? []).map(({ id, email }) => ({
				id,
				billing_details: { email },
			})),
		);
	},
});
stub(stripeClient.paymentMethods, {
	detach: async (id: string) => {
		const paymentMethod = [...customers.values()]
			.flatMap((customer) => customer.paymentMethods ?? [])
			.find((candidate) => candidate.id === id);
		if (!paymentMethod || paymentMethod.alreadyDetached) {
			throw missing(`No such PaymentMethod: '${id}'`);
		}
		paymentMethod.alreadyDetached = true;
		log.push(`payment-method.detach ${id}`);
	},
});

const { purgeAccount } = await import("./purgeAccount");
const purge = () => purgeAccount(USER_ID);

const realFetch = globalThis.fetch;

describe("purgeAccount", () => {
	beforeEach(() => {
		organizations = [];
		customers = new Map();
		log = [];
		posthogRequests = [];
		failCustomerDelete = null;
		failPageStoragePurge = null;
		billingRecipients = [];
		posthogResponse = () =>
			Response.json(
				{ persons_found: 1, persons_deleted: 1, deletion_errors: [] },
				{ status: 202 },
			);
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			posthogRequests.push({ url, init });
			log.push("posthog.delete");
			return posthogResponse();
		}) as typeof fetch;
	});

	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	test("deletes the PostHog person with their events, then an uncharged customer, before tombstoning", async () => {
		organizations = [
			{ id: "org-solo", memberIds: [USER_ID], stripeCustomerId: "cus_solo" },
		];
		customers.set("cus_solo", {
			deleted: false,
			activeSubscriptionIds: ["sub_solo"],
			charges: [{ status: "failed" }],
		});

		await purge();

		expect(posthogRequests).toHaveLength(1);
		const [request] = posthogRequests;
		expect(request?.url).toBe(
			"https://posthog.test/api/projects/264803/persons/bulk_delete/",
		);
		expect(request?.init.method).toBe("POST");
		expect(new Headers(request?.init.headers).get("authorization")).toBe(
			"Bearer phx_test",
		);
		expect(JSON.parse(request?.init.body as string)).toEqual({
			distinct_ids: [USER_ID],
			delete_events: true,
		});
		expect(log).toEqual([
			"posthog.delete",
			`page-storage.purge ${USER_ID}`,
			"settle org-solo",
			"subscription.cancel sub_solo",
			"charges.list cus_solo",
			"customer.delete cus_solo",
			"organization.delete org-solo",
			"tombstone",
		]);
	});

	test("keeps a customer that was ever charged, even if refunded, without its payment methods or contact details", async () => {
		organizations = [
			{ id: "org-paid", memberIds: [USER_ID], stripeCustomerId: "cus_paid" },
		];
		customers.set("cus_paid", {
			deleted: false,
			activeSubscriptionIds: [],
			charges: [{ status: "failed" }, { status: "succeeded", refunded: true }],
			email: USER_EMAIL,
			paymentMethods: [
				{ id: "pm_card", email: USER_EMAIL },
				{ id: "pm_other", email: null },
			],
		});

		await purge();

		expect(customerById("cus_paid").deleted).toBe(false);
		expect(log).toEqual([
			"posthog.delete",
			`page-storage.purge ${USER_ID}`,
			"settle org-paid",
			"charges.list cus_paid",
			"payment-method.detach pm_card",
			"payment-method.detach pm_other",
			`customer.update cus_paid ${JSON.stringify({
				email: "",
				name: "",
				individual_name: "",
				phone: "",
				address: "",
				shipping: "",
			})}`,
			"organization.delete org-paid",
			"tombstone",
		]);
	});

	test("leaves a shared organization's customer alone and lowers its seats", async () => {
		organizations = [
			{
				id: "org-shared",
				memberIds: [USER_ID, "user-2"],
				stripeCustomerId: "cus_shared",
				subscription: { stripeSubscriptionId: "sub_shared", plan: "pro" },
			},
		];
		customers.set("cus_shared", {
			deleted: false,
			activeSubscriptionIds: ["sub_shared"],
			charges: [],
			email: "billing@example.com",
		});

		await purge();

		expect(log).toEqual([
			"posthog.delete",
			`page-storage.purge ${USER_ID}`,
			"subscription.update sub_shared 1",
			"tombstone",
		]);
	});

	test("detaches only the departing person's payment methods from a shared customer", async () => {
		organizations = [
			{
				id: "org-shared",
				memberIds: [USER_ID, "user-2"],
				stripeCustomerId: "cus_shared",
			},
		];
		customers.set("cus_shared", {
			deleted: false,
			activeSubscriptionIds: ["sub_theirs"],
			charges: [{ status: "succeeded" }],
			email: "billing@example.com",
			paymentMethods: [
				{ id: "pm_their_email", email: "person@example.COM" },
				{ id: "pm_their_subscription", email: null },
				{ id: "pm_colleague", email: "colleague@example.com" },
				{ id: "pm_colleague_subscription", email: null },
			],
			subscriptions: [
				{
					id: "sub_theirs",
					userId: USER_ID,
					defaultPaymentMethod: "pm_their_subscription",
				},
				{
					id: "sub_colleague",
					userId: "user-2",
					defaultPaymentMethod: "pm_colleague_subscription",
				},
			],
		});

		await purge();

		expect(log).toEqual([
			"posthog.delete",
			`page-storage.purge ${USER_ID}`,
			"payment-method.detach pm_their_email",
			"payment-method.detach pm_their_subscription",
			"tombstone",
		]);
	});

	test("moves a shared customer's email from the departing person to a remaining owner", async () => {
		organizations = [
			{
				id: "org-shared",
				memberIds: [USER_ID, "user-2", "user-3"],
				stripeCustomerId: "cus_shared",
			},
		];
		customers.set("cus_shared", {
			deleted: false,
			activeSubscriptionIds: [],
			charges: [],
			email: "person@example.com",
		});
		billingRecipients = [
			{ id: USER_ID, email: USER_EMAIL, role: "owner" },
			{ id: "user-2", email: "admin@example.com", role: "admin" },
			{ id: "user-3", email: "owner@example.com", role: "owner" },
		];

		await purge();

		expect(customerById("cus_shared").email).toBe("owner@example.com");
	});

	test("clears a shared customer's email when no other billing recipient remains", async () => {
		organizations = [
			{
				id: "org-shared",
				memberIds: [USER_ID, "user-2"],
				stripeCustomerId: "cus_shared",
			},
		];
		customers.set("cus_shared", {
			deleted: false,
			activeSubscriptionIds: [],
			charges: [],
			email: USER_EMAIL,
		});
		billingRecipients = [{ id: USER_ID, email: USER_EMAIL, role: "owner" }];

		await purge();

		expect(customerById("cus_shared").email).toBe("");
	});

	test("re-running after payment methods were detached or the kept customer deleted completes the purge", async () => {
		organizations = [
			{
				id: "org-shared",
				memberIds: [USER_ID, "user-2"],
				stripeCustomerId: "cus_shared",
			},
			{ id: "org-paid", memberIds: [USER_ID], stripeCustomerId: "cus_paid" },
		];
		customers.set("cus_shared", {
			deleted: false,
			activeSubscriptionIds: [],
			charges: [],
			paymentMethods: [
				{ id: "pm_theirs", email: USER_EMAIL, alreadyDetached: true },
			],
		});
		customers.set("cus_paid", {
			deleted: true,
			activeSubscriptionIds: [],
			charges: [{ status: "succeeded" }],
		});
		await purge();

		expect(log).toEqual([
			"posthog.delete",
			`page-storage.purge ${USER_ID}`,
			"settle org-paid",
			"charges.list cus_paid",
			"organization.delete org-paid",
			"tombstone",
		]);
	});

	test("re-running after the person and customer are already gone completes the purge", async () => {
		organizations = [
			{ id: "org-solo", memberIds: [USER_ID], stripeCustomerId: "cus_gone" },
		];
		customers.set("cus_gone", {
			deleted: true,
			activeSubscriptionIds: [],
			charges: [],
		});
		posthogResponse = () =>
			Response.json(
				{ persons_found: 0, persons_deleted: 0, deletion_errors: [] },
				{ status: 202 },
			);

		await purge();
		expect(log).toEqual([
			"posthog.delete",
			`page-storage.purge ${USER_ID}`,
			"settle org-solo",
			"charges.list cus_gone",
			"organization.delete org-solo",
			"tombstone",
		]);
	});

	test("a PostHog failure stops the purge before Stripe or the database", async () => {
		organizations = [
			{ id: "org-solo", memberIds: [USER_ID], stripeCustomerId: "cus_solo" },
		];
		customers.set("cus_solo", {
			deleted: false,
			activeSubscriptionIds: ["sub_solo"],
			charges: [],
		});
		posthogResponse = () =>
			new Response('{"detail":"missing scope person:write"}', { status: 403 });

		await expect(purge()).rejects.toThrow("PostHog person deletion error: 403");
		expect(log).toEqual(["posthog.delete"]);
	});

	test("a hub that kept records leaves the user untombstoned", async () => {
		organizations = [
			{ id: "org-solo", memberIds: [USER_ID], stripeCustomerId: "cus_solo" },
		];
		customers.set("cus_solo", {
			deleted: false,
			activeSubscriptionIds: [],
			charges: [],
		});
		failPageStoragePurge = new Error("Page storage kept records on 1 page(s)");

		await expect(purge()).rejects.toThrow("Page storage kept records");
		expect(log).toEqual(["posthog.delete", `page-storage.purge ${USER_ID}`]);
	});

	test("a Stripe error other than a missing customer leaves the user untombstoned", async () => {
		organizations = [
			{ id: "org-solo", memberIds: [USER_ID], stripeCustomerId: "cus_solo" },
		];
		customers.set("cus_solo", {
			deleted: false,
			activeSubscriptionIds: [],
			charges: [],
		});
		failCustomerDelete = Object.assign(new Error("rate limited"), {
			code: "rate_limit",
		});

		await expect(purge()).rejects.toThrow("rate limited");
		expect(log).toEqual([
			"posthog.delete",
			`page-storage.purge ${USER_ID}`,
			"settle org-solo",
			"charges.list cus_solo",
		]);
	});
});
