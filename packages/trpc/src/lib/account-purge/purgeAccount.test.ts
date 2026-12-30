import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { stripeClient } from "@superset/auth/stripe";
import { db, dbWs } from "@superset/db/client";
import { getTableName, type SQL, type Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { setTestEnv } from "../../../test/env";
import { stub } from "../../../test/stub";
import * as organizationTeardown from "../organization-teardown";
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
}

const USER_ID = "user-1";

let organizations: FakeOrganization[] = [];
let customers: Map<string, FakeCustomer>;
let log: string[] = [];
let tombstoneDeletes: Array<{ table: string; sql: string; params: unknown[] }> =
	[];
let tombstoneUpdates: Array<{
	table: string;
	values: Record<string, unknown>;
	params: unknown[];
}> = [];
let posthogResponse: () => Response;
let posthogRequests: Array<{ url: string; init: RequestInit }> = [];
let failCustomerDelete: Error | null = null;
let failPageStoragePurge: Error | null = null;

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

setTestEnv({
	POSTHOG_API_HOST: "https://posthog.test",
	POSTHOG_PROJECT_ID: "264803",
	POSTHOG_API_KEY: "phx_test",
});

const tx = {
	delete: (table: Table) => ({
		where: async (condition: SQL) => {
			const { sql, params } = dialect.sqlToQuery(condition);
			tombstoneDeletes.push({ table: getTableName(table), sql, params });
		},
	}),
	update: (table: Table) => ({
		set: (values: Record<string, unknown>) => ({
			where: async (condition: SQL) => {
				const { params } = dialect.sqlToQuery(condition);
				tombstoneUpdates.push({ table: getTableName(table), values, params });
			},
		}),
	}),
};

let cloudOutcome: "done" | "queued" = "done";
stub(organizationTeardown, {
	deleteOrganizationCloud: async (organizationId: string) => {
		log.push(`cloud.delete ${organizationId}`);
		return cloudOutcome;
	},
	releaseDepartingMemberCloud: async (
		organizationId: string,
		userId: string,
	) => {
		log.push(`cloud.release ${organizationId} ${userId}`);
	},
});
stub(db.query.members, {
	findMany: async () =>
		organizations
			.filter((org) => org.memberIds.includes(USER_ID))
			.map((org) => ({ organizationId: org.id, userId: USER_ID })),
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
	list: async ({ customer }: { customer: string }) => ({
		data: customerById(customer).activeSubscriptionIds.map((id) => ({
			id,
		})),
	}),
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
});

const { purgeAccount } = await import("./purgeAccount");
const purge = () => purgeAccount(USER_ID);

const realFetch = globalThis.fetch;

describe("purgeAccount", () => {
	beforeEach(() => {
		organizations = [];
		customers = new Map();
		log = [];
		tombstoneDeletes = [];
		posthogRequests = [];
		tombstoneUpdates = [];
		failCustomerDelete = null;
		failPageStoragePurge = null;
		posthogResponse = () =>
			Response.json(
				{ persons_found: 1, persons_deleted: 1, deletion_errors: [] },
				{ status: 202 },
			);
		cloudOutcome = "done";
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
			"cloud.delete org-solo",
			"subscription.cancel sub_solo",
			"charges.list cus_solo",
			"customer.delete cus_solo",
			"organization.delete org-solo",
			"tombstone",
		]);
	});

	test("deletes the person's API keys, device codes, agent sign-ins and GitHub connection", async () => {
		await purge();

		const deletedForUser = tombstoneDeletes
			.filter((entry) => entry.params.includes(USER_ID))
			.map((entry) => entry.table);
		expect(deletedForUser).toEqual(
			expect.arrayContaining([
				"apikeys",
				"device_codes",
				"agent_credentials",
				"github_user_connections",
			]),
		);
	});

	test("deletes the person's own connector tokens but not organization connections", async () => {
		await purge();

		const connectionDeletes = tombstoneDeletes.filter(
			(entry) => entry.table === "connections",
		);
		expect(connectionDeletes).toHaveLength(1);
		expect(connectionDeletes[0]?.sql).toBe(
			'("connections"."connected_by_user_id" = $1 and "connections"."owner_kind" = $2)',
		);
		expect(connectionDeletes[0]?.params).toEqual([USER_ID, "user"]);
	});

	test("deletes the person's public handle and leaderboard data", async () => {
		await purge();

		for (const table of ["handles", "leaderboard_participants"]) {
			expect(tombstoneDeletes.filter((entry) => entry.table === table)).toEqual(
				[{ table, sql: `"${table}"."user_id" = $1`, params: [USER_ID] }],
			);
		}
	});

	test("pauses the automations of the person's own Devs", async () => {
		await purgeAccount(USER_ID);

		expect(
			tombstoneUpdates.filter((entry) => entry.table === "automations"),
		).toEqual([
			{ table: "automations", values: { enabled: false }, params: [USER_ID] },
		]);
	});

	test("keeps a customer that was ever successfully charged, even if refunded", async () => {
		organizations = [
			{ id: "org-paid", memberIds: [USER_ID], stripeCustomerId: "cus_paid" },
		];
		customers.set("cus_paid", {
			deleted: false,
			activeSubscriptionIds: [],
			charges: [{ status: "failed" }, { status: "succeeded", refunded: true }],
		});

		await purge();

		expect(customerById("cus_paid").deleted).toBe(false);
		expect(log).toEqual([
			"posthog.delete",
			`page-storage.purge ${USER_ID}`,
			"cloud.delete org-paid",
			"charges.list cus_paid",
			"organization.delete org-paid",
			"tombstone",
		]);
	});

	test("archives the person's cloud in a shared organization, leaves its customer alone and lowers its seats", async () => {
		organizations = [
			{
				id: "org-shared",
				memberIds: [USER_ID, "user-2"],
				stripeCustomerId: "cus_shared",
				subscription: { stripeSubscriptionId: "sub_shared", plan: "pro" },
			},
		];

		await purge();

		expect(log).toEqual([
			"posthog.delete",
			`page-storage.purge ${USER_ID}`,
			`cloud.release org-shared ${USER_ID}`,
			"subscription.update sub_shared 1",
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
			"cloud.delete org-solo",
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
			"cloud.delete org-solo",
			"charges.list cus_solo",
		]);
	});

	test("a sole-member organization whose cloud data is still being deleted stays, and the user is not tombstoned", async () => {
		organizations = [
			{ id: "org-solo", memberIds: [USER_ID], stripeCustomerId: "cus_solo" },
		];
		customers.set("cus_solo", {
			deleted: false,
			activeSubscriptionIds: ["sub_solo"],
			charges: [],
		});
		cloudOutcome = "queued";

		await expect(purge()).rejects.toThrow("still being deleted");
		expect(log).toEqual([
			"posthog.delete",
			`page-storage.purge ${USER_ID}`,
			"cloud.delete org-solo",
		]);
	});
});
