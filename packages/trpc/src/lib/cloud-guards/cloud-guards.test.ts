import { beforeEach, describe, expect, test } from "bun:test";
import * as billing from "@superset/auth/billing";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";

let cloudAccessByOrganization: Record<string, boolean>;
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
stub(billing, {
	organizationBilling: (organizationId: string) => {
		billingReads.push(organizationId);
		return billingError
			? Promise.reject(billingError)
			: Promise.resolve({
					cloudAccess: cloudAccessByOrganization[organizationId] ?? false,
				});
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
		storedEmail = "stored@superset.sh";
		cloudAccessByOrganization = { "org-cloud": true };
	});

	test("allows an organization whose plan has cloud access", async () => {
		await assertCloudAccess(signedIn("someone@superset.sh"), "org-cloud");
		expect(billingReads).toEqual(["org-cloud"]);
	});

	test("refuses an organization whose plan has no cloud access", async () => {
		await expect(
			assertCloudAccess(signedIn("Someone@Example.com"), "org-free"),
		).rejects.toThrow(/not enabled for someone@example.com/);
	});

	test("refuses a caller with no organization", async () => {
		await expect(
			assertCloudAccess(signedIn("someone@superset.sh"), null),
		).rejects.toThrow(/not enabled for/);
		expect(billingReads).toEqual([]);
	});

	test("spends no query when the loaded session is this user", async () => {
		await assertCloudAccess(signedIn("someone@superset.sh"), "org-cloud");
		expect(lookups).toBe(0);
	});

	// A cookie session and a bearer can describe different people, so the
	// loaded row is only usable when it is this user's.
	test("names the stored email when the session is somebody else", async () => {
		await expect(
			assertCloudAccess(signedIn("other@superset.sh", "user-2"), "org-free"),
		).rejects.toThrow(/stored@superset.sh/);
		expect(lookups).toBe(1);
	});

	test("refuses a user with no email on record", async () => {
		storedEmail = null;
		await expect(
			assertCloudAccess(
				{ principal: { userId: "user-1" }, session: null },
				"org-free",
			),
		).rejects.toThrow(/this account/);
	});
});

describe("cloudAccess within one request", () => {
	beforeEach(() => {
		billingReads = [];
		billingError = null;
		cloudAccessByOrganization = { "org-cloud": true };
	});

	const inRequest = (headers: Headers) => ({
		...signedIn("someone@superset.sh"),
		headers,
	});

	test("a batch reads billing once per organization", async () => {
		const headers = new Headers();
		await Promise.all([
			assertCloudAccess(inRequest(headers), "org-cloud"),
			assertCloudAccess(inRequest(headers), "org-cloud"),
			assertCloudAccess(inRequest(headers), "org-cloud"),
		]);
		expect(billingReads).toHaveLength(1);
	});

	test("a rejected read is not remembered", async () => {
		const headers = new Headers();
		billingError = new Error("billing unavailable");
		await expect(
			assertCloudAccess(inRequest(headers), "org-cloud"),
		).rejects.toThrow("billing unavailable");
		billingError = null;
		await assertCloudAccess(inRequest(headers), "org-cloud");
		expect(billingReads).toHaveLength(2);
	});

	test("the next request reads again", async () => {
		await assertCloudAccess(inRequest(new Headers()), "org-cloud");
		cloudAccessByOrganization = {};
		await expect(
			assertCloudAccess(inRequest(new Headers()), "org-cloud"),
		).rejects.toThrow(/not enabled for/);
		expect(billingReads).toHaveLength(2);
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
