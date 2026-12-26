import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";
import * as activationEvents from "../../lib/activation-events";
import { posthog } from "../../lib/analytics";
import * as billingPlan from "../../lib/billing/plan";

const membership = (organizationId: string) => ({
	organizationId,
	organization: { id: organizationId },
});

stub(db.query.members, {
	findMany: async () => [membership("box-org"), membership("other-org")],
});
stub(posthog, { capture: () => {}, isFeatureEnabled: async () => false });
stub(activationEvents, { emitAppFirstOpened: async () => {} });
stub(billingPlan, {
	organizationPlanName: async (id: string) =>
		id === "box-org" ? "Free" : "Pro",
});

const { userRouter } = await import("./user");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const callerFor = (
	sandboxCaller: {
		workspaceId: string;
		organizationId: string;
		userId: string;
	} | null,
) =>
	createCallerFactory(createTRPCRouter({ user: userRouter }))(
		createTRPCContext({
			session: {
				user: { id: "creator", email: "creator@example.com" },
				session: { activeOrganizationId: "box-org" },
			} as never,
			auth: {} as never,
			headers: new Headers(),
			sandboxCaller,
		}),
	);

describe("user.myOrganizations", () => {
	test("lists only a box's own organization", async () => {
		const box = callerFor({
			workspaceId: "box",
			organizationId: "box-org",
			userId: "creator",
		});
		expect((await box.user.myOrganizations()).map((org) => org.id)).toEqual([
			"box-org",
		]);
	});

	test("lists every organization for a signed-in client", async () => {
		expect(
			(await callerFor(null).user.myOrganizations()).map((org) => org.id),
		).toEqual(["box-org", "other-org"]);
	});
});

describe("user.myOrganizationPlans", () => {
	test("denies cloud workspace credentials", async () => {
		const box = callerFor({
			workspaceId: "box",
			organizationId: "box-org",
			userId: "creator",
		});
		await expect(box.user.myOrganizationPlans()).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
	});

	test("names every organization for a signed-in client", async () => {
		expect(await callerFor(null).user.myOrganizationPlans()).toEqual({
			"box-org": "Free",
			"other-org": "Pro",
		});
	});
});
