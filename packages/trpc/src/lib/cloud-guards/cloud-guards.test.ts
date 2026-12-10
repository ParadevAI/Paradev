import { beforeEach, describe, expect, test } from "bun:test";
import * as autumnBilling from "@superset/auth/billing";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";

let planTier: string;
let cloudWorkspaces = false;
let billingError: Error | null = null;
let billingReads: string[] = [];
let storedEmail: string | null;
let lookups = 0;

stub(db.query.users, {
	findFirst: () => {
		lookups += 1;
		return Promise.resolve(
			storedEmail === null ? undefined : { email: storedEmail },
		);
	},
});
stub(autumnBilling, {
	organizationBilling: (organizationId: string) => {
		billingReads.push(organizationId);
		return billingError
			? Promise.reject(billingError)
			: Promise.resolve({ planTier, cloudWorkspaces });
	},
});

const { assertCloudAccess, organizationOrFirst } = await import(
	"./cloud-guards"
);

const signedIn = (email: string, id = "user-1") => ({
	principal: { userId: "user-1" },
	session: { user: { id, email } },
});

describe("assertCloudAccess", () => {
	beforeEach(() => {
		billingReads = [];
		billingError = null;
		lookups = 0;
		storedEmail = "stored@example.com";
		cloudWorkspaces = false;
	});

	test("allows a Pro organization that has the cloud_access feature", async () => {
		planTier = "pro";
		cloudWorkspaces = true;
		await assertCloudAccess(signedIn("someone@example.com"), "org-1");
		expect(billingReads).toEqual(["org-1"]);
		expect(lookups).toBe(0);
	});

	for (const tier of ["team", "ultra", "enterprise"]) {
		test(`allows ${tier} without the feature, until every subscription carries it`, async () => {
			planTier = tier;
			await assertCloudAccess(signedIn("someone@example.com"), "org-1");
		});
	}

	for (const tier of ["free", "pro"]) {
		test(`refuses ${tier} without the feature, naming the account`, async () => {
			planTier = tier;
			await expect(
				assertCloudAccess(signedIn("Someone@Example.com"), "org-1"),
			).rejects.toThrow(
				"Cloud workspaces are not enabled for someone@example.com.",
			);
		});
	}

	test("an internal email on a free plan is refused", async () => {
		planTier = "free";
		await expect(
			assertCloudAccess(signedIn("someone@superset.sh"), "org-1"),
		).rejects.toThrow(/not enabled for/);
	});

	test("refuses without an organization, and reads no billing", async () => {
		planTier = "team";
		await expect(
			assertCloudAccess(signedIn("someone@example.com"), null),
		).rejects.toThrow(/not enabled for/);
		expect(billingReads).toEqual([]);
	});

	test("refuses when billing cannot be read", async () => {
		planTier = "team";
		cloudWorkspaces = true;
		billingError = new Error("billing unavailable");
		await expect(
			assertCloudAccess(signedIn("someone@example.com"), "org-1"),
		).rejects.toThrow(/not enabled for/);
	});

	// A cookie session and a bearer can describe different people, so the
	// loaded row is only usable when it is this user's.
	test("looks the user up for the refusal when the session is somebody else", async () => {
		planTier = "free";
		await expect(
			assertCloudAccess(signedIn("other@example.com", "user-2"), "org-1"),
		).rejects.toThrow("not enabled for stored@example.com.");
		expect(lookups).toBe(1);
	});

	test("refuses a user with no email on record as this account", async () => {
		planTier = "free";
		storedEmail = null;
		await expect(
			assertCloudAccess(
				{ principal: { userId: "user-1" }, session: null },
				"org-1",
			),
		).rejects.toThrow(/this account/);
	});
});

describe("cloudAccess within one request", () => {
	beforeEach(() => {
		billingReads = [];
		billingError = null;
		planTier = "team";
		cloudWorkspaces = false;
	});

	const inRequest = (headers: Headers) => ({
		...signedIn("someone@example.com"),
		headers,
	});

	test("a batch reads billing once per organization", async () => {
		const headers = new Headers();
		await Promise.all([
			assertCloudAccess(inRequest(headers), "org-1"),
			assertCloudAccess(inRequest(headers), "org-1"),
			assertCloudAccess(inRequest(headers), "org-2"),
		]);
		expect(billingReads).toEqual(["org-1", "org-2"]);
	});

	test("the next request reads again", async () => {
		await assertCloudAccess(inRequest(new Headers()), "org-1");
		planTier = "pro";
		await expect(
			assertCloudAccess(inRequest(new Headers()), "org-1"),
		).rejects.toThrow(/not enabled for/);
		expect(billingReads).toEqual(["org-1", "org-1"]);
	});
});

describe("organizationOrFirst", () => {
	const caller = (
		activeOrganizationId: string | null,
		organizationIds?: string[],
	) => ({
		principal: { userId: "user-1" },
		session: organizationIds ? { session: { organizationIds } } : null,
		activeOrganizationId,
		sandboxCaller: null,
	});

	test("a bearer that names no organization gets its token's first", () => {
		expect(organizationOrFirst(caller(null, ["org-a", "org-b"]))).toBe("org-a");
	});

	test("the organization a request names wins", () => {
		expect(organizationOrFirst(caller("org-b", ["org-a", "org-b"]))).toBe(
			"org-b",
		);
	});
});
