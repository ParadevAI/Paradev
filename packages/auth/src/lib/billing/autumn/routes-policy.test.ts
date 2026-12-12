import { describe, expect, test } from "bun:test";
import type { AutumnCatalogPlan } from "@superset/shared/billing";
import {
	ADMIN_EXPAND,
	autoTopupThresholdGbMinutes,
	carryOverCloudUsage,
	checkoutSessionParams,
	OWNER_EXPAND,
	ROUTE_ROLES,
} from "./routes-policy";

describe("billing routes keep today's owner and admin rules", () => {
	test("only owners can buy, change or open the portal", () => {
		expect(ROUTE_ROLES.attach).toEqual(["owner"]);
		expect(ROUTE_ROLES.updateSubscription).toEqual(["owner"]);
		expect(ROUTE_ROLES.openCustomerPortal).toEqual(["owner"]);
	});

	test("admins can read and preview, members can only list plans", () => {
		expect(ROUTE_ROLES.previewAttach).toContain("admin");
		expect(ROUTE_ROLES.getOrCreateCustomer).not.toContain("member");
		expect(ROUTE_ROLES.listPlans).toContain("member");
	});

	test("card and billing address stay owner-only", () => {
		expect(OWNER_EXPAND).toContain("payment_method");
		expect(ADMIN_EXPAND).not.toContain("payment_method");
		expect(ADMIN_EXPAND).not.toContain("billing_details");
		expect(ADMIN_EXPAND).not.toContain("invoices");
	});

	test("checkout settings are the server's: address required, codes only on monthly, org metadata", () => {
		expect(
			checkoutSessionParams({
				yearly: false,
				organizationId: "org_1",
				userId: "user_1",
			}),
		).toEqual({
			allow_promotion_codes: true,
			billing_address_collection: "required",
			tax_id_collection: { enabled: true },
			customer_update: { name: "auto", address: "auto" },
			metadata: { organizationId: "org_1", initiatedByUserId: "user_1" },
			subscription_data: {
				metadata: { organizationId: "org_1", userId: "user_1" },
			},
		});
		expect(
			checkoutSessionParams({
				yearly: true,
				organizationId: "org_1",
				userId: "user_1",
			}).allow_promotion_codes,
		).toBe(false);
	});

	test("only Team to Ultra keeps the cloud usage already counted", () => {
		const plan = (id: string, family: string): AutumnCatalogPlan => ({
			id,
			name: id,
			items: [],
			metadata: { family },
		});
		const plans = [
			plan("team", "team"),
			plan("team_annual", "team"),
			plan("ultra", "ultra"),
			plan("pro_v2", "pro"),
		];
		expect(carryOverCloudUsage("team", "ultra", plans)).toEqual({
			carryOverUsages: { enabled: true, featureIds: ["box_gb_minutes"] },
		});
		expect(carryOverCloudUsage("team", "pro_v2", plans)).toEqual({});
		expect(carryOverCloudUsage("team", "team_annual", plans)).toEqual({});
		expect(carryOverCloudUsage("pro_v2", "team", plans)).toEqual({});
		expect(carryOverCloudUsage(null, "ultra", plans)).toEqual({});
	});

	test("setAutoTopup rejects a threshold of 0 in dollars and in GB-hours", () => {
		const pack = { gbMinutes: 60, price: 0.06 };
		expect(autoTopupThresholdGbMinutes(pack, { usd: 0 })).toBeNull();
		expect(autoTopupThresholdGbMinutes(pack, { units: 0 })).toBeNull();
		expect(autoTopupThresholdGbMinutes(pack, { usd: 6 })).toBe(6000);
		expect(autoTopupThresholdGbMinutes(pack, { units: 100 })).toBe(6000);
	});
});
