import { beforeEach, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import type { PlanTier } from "@superset/shared/billing";
import { stub } from "../../../test/stub";

const STRIPE_ORG = "org-stripe";
const AUTUMN_ONLY_ORG = "org-autumn-only";
const FREE_ORG = "org-free";

stub(db, {
	select: () => ({
		from: () => ({ where: async () => [{ id: STRIPE_ORG }] }),
	}),
});

const { syncingOrganizationIds } = await import("./syncPolicy");

let reads: string[] = [];
const autumnTiers: Record<string, PlanTier> = {
	[AUTUMN_ONLY_ORG]: "pro",
	[FREE_ORG]: "free",
};
const readPlan = async (organizationId: string) => {
	reads.push(organizationId);
	return autumnTiers[organizationId] ?? null;
};

beforeEach(() => {
	reads = [];
});

test("a paid plan only in Autumn syncs, a free one does not, a Stripe-backed one is not read from Autumn", async () => {
	const syncing = await syncingOrganizationIds(
		[STRIPE_ORG, AUTUMN_ONLY_ORG, FREE_ORG],
		readPlan,
	);
	expect([...syncing].sort()).toEqual([AUTUMN_ONLY_ORG, STRIPE_ORG]);
	expect(reads.sort()).toEqual([AUTUMN_ONLY_ORG, FREE_ORG]);
});

test("an organization whose plan cannot be read does not sync", async () => {
	const log = console.error;
	console.error = () => {};
	try {
		const syncing = await syncingOrganizationIds([AUTUMN_ONLY_ORG], () =>
			Promise.reject(new Error("Autumn is down")),
		);
		expect(syncing.has(AUTUMN_ONLY_ORG)).toBe(false);
	} finally {
		console.error = log;
	}
});
