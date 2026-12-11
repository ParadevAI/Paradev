import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";
import { posthog } from "../analytics";

let flagResult: boolean | undefined;
let flagError: Error | null = null;
let storedEmail: string | null;
let lookups = 0;
let calls: Array<{
	key: string;
	distinctId: string;
	options?: { personProperties?: Record<string, string> };
}> = [];

stub(db.query.users, {
	findFirst: () => {
		lookups += 1;
		return Promise.resolve(
			storedEmail === null ? undefined : { email: storedEmail },
		);
	},
});
stub(posthog, {
	isFeatureEnabled: (
		key: string,
		distinctId: string,
		options?: { personProperties?: Record<string, string> },
	) => {
		calls.push({ key, distinctId, options });
		return flagError ? Promise.reject(flagError) : Promise.resolve(flagResult);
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
		calls = [];
		lookups = 0;
		storedEmail = "stored@superset.sh";
	});

	test("allows an account the flag is enabled for", async () => {
		flagResult = true;
		await assertCloudAccess(signedIn("Someone@Superset.sh"), null);
	});

	test("evaluates cloud-workspaces for the user, by normalized email", async () => {
		flagResult = true;
		await assertCloudAccess(signedIn("Someone@Superset.sh"), null);

		expect(calls).toHaveLength(1);
		expect(calls[0]?.key).toBe("cloud-workspaces");
		expect(calls[0]?.distinctId).toBe("user-1");
		expect(calls[0]?.options?.personProperties).toEqual({
			email: "someone@superset.sh",
			plan_tier: "none",
		});
	});

	test("spends no query when the loaded session is this user", async () => {
		flagResult = true;
		await assertCloudAccess(signedIn("someone@superset.sh"), null);
		expect(lookups).toBe(0);
	});

	// A cookie session and a bearer can describe different people, so the
	// loaded row is only usable when it is this user's.
	test("looks the user up when the session is somebody else", async () => {
		flagResult = true;
		await assertCloudAccess(signedIn("other@superset.sh", "user-2"), null);

		expect(lookups).toBe(1);
		expect(calls[0]?.options?.personProperties).toEqual({
			email: "stored@superset.sh",
			plan_tier: "none",
		});
	});

	test("refuses an account the flag is disabled for", async () => {
		flagResult = false;
		await expect(
			assertCloudAccess(signedIn("someone@example.com"), null),
		).rejects.toThrow(/not enabled for/);
	});

	// The one that matters: posthog-node resolves undefined when it cannot
	// reach PostHog, and an `enabled === false` check would hand out sandboxes
	// during an outage.
	test("refuses when the flag cannot be evaluated", async () => {
		flagResult = undefined;
		await expect(
			assertCloudAccess(signedIn("someone@superset.sh"), null),
		).rejects.toThrow(/not enabled for/);
	});

	test("refuses a user with no email on record", async () => {
		flagResult = false;
		storedEmail = null;
		await expect(
			assertCloudAccess(
				{ principal: { userId: "user-1" }, session: null },
				null,
			),
		).rejects.toThrow(/this account/);
	});
});

describe("cloudAccess within one request", () => {
	beforeEach(() => {
		calls = [];
		flagResult = true;
		flagError = null;
	});

	const inRequest = (headers: Headers) => ({
		...signedIn("someone@superset.sh"),
		headers,
	});

	test("a batch asks PostHog once per organization", async () => {
		const headers = new Headers();
		await Promise.all([
			assertCloudAccess(inRequest(headers), null),
			assertCloudAccess(inRequest(headers), null),
			assertCloudAccess(inRequest(headers), null),
		]);
		expect(calls).toHaveLength(1);
	});

	test("a rejected evaluation is not remembered", async () => {
		const headers = new Headers();
		flagError = new Error("flags unavailable");
		await expect(assertCloudAccess(inRequest(headers), null)).rejects.toThrow(
			"flags unavailable",
		);
		flagError = null;
		await assertCloudAccess(inRequest(headers), null);
		expect(calls).toHaveLength(2);
	});

	test("the next request asks again", async () => {
		await assertCloudAccess(inRequest(new Headers()), null);
		flagResult = false;
		await expect(
			assertCloudAccess(inRequest(new Headers()), null),
		).rejects.toThrow(/not enabled for/);
		expect(calls).toHaveLength(2);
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
