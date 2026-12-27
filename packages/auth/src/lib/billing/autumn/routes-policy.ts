import {
	AUTO_TOPUP_THRESHOLD,
	type AutumnCatalogPlan,
	autoTopupThresholdForUsd,
	BOX_GB_MINUTES_FEATURE_ID,
	type GbHourPack,
	PLAN_METADATA,
} from "@superset/shared/billing";

export type BillingRole = "owner" | "admin" | "member";

export const ROUTE_ROLES = {
	attach: ["owner"],
	buyGbHours: ["owner"],
	setAutoTopup: ["owner"],
	updateSubscription: ["owner"],
	openCustomerPortal: ["owner"],
	previewAttach: ["owner", "admin"],
	previewUpdateSubscription: ["owner", "admin"],
	getOrCreateCustomer: ["owner", "admin"],
	aggregateEvents: ["owner", "admin"],
	listPlans: ["owner", "admin", "member"],
} as const satisfies Record<string, readonly BillingRole[]>;

/** Routes that would bill through Stripe, which AWS Marketplace organizations must not use. */
export const STRIPE_BILLED_ROUTES: ReadonlySet<keyof typeof ROUTE_ROLES> =
	new Set(["attach", "buyGbHours", "setAutoTopup", "updateSubscription"]);

export const OWNER_EXPAND = [
	"subscriptions.plan",
	"flags.feature",
	"balances.feature",
	"invoices",
	"payment_method",
	"billing_details",
] as const;
export const ADMIN_EXPAND = [
	"subscriptions.plan",
	"flags.feature",
	"balances.feature",
] as const;

/** Autumn refuses the option on a scheduled change (a downgrade) and moves Pro usage onto the pay-per-use row, so only Team to Ultra sends it. */
export function carryOverCloudUsage(
	leavingPlanId: string | null,
	targetPlanId: string,
	plans: AutumnCatalogPlan[],
) {
	const familyOf = (planId: string | null) =>
		plans.find((plan) => plan.id === planId)?.metadata?.[PLAN_METADATA.family];
	return familyOf(leavingPlanId) === "team" &&
		familyOf(targetPlanId) === "ultra"
		? {
				carryOverUsages: {
					enabled: true,
					featureIds: [BOX_GB_MINUTES_FEATURE_ID],
				},
			}
		: {};
}

export function checkoutSessionParams(args: {
	yearly: boolean;
	organizationId: string;
	userId: string;
	cancelUrl?: string;
}): Record<string, unknown> {
	return {
		...(args.cancelUrl ? { cancel_url: args.cancelUrl } : {}),
		allow_promotion_codes: !args.yearly,
		billing_address_collection: "required",
		tax_id_collection: { enabled: true },
		customer_update: { name: "auto", address: "auto" },
		metadata: {
			organizationId: args.organizationId,
			initiatedByUserId: args.userId,
		},
		subscription_data: {
			metadata: { organizationId: args.organizationId, userId: args.userId },
		},
	};
}

/** The threshold in GB-minutes that `setAutoTopup` stores; null outside `AUTO_TOPUP_THRESHOLD`. */
export function autoTopupThresholdGbMinutes(
	pack: GbHourPack,
	threshold: { usd: number } | { units: number },
): number | null {
	if ("usd" in threshold) {
		return autoTopupThresholdForUsd(pack, threshold.usd)?.gbMinutes ?? null;
	}
	if (
		threshold.units < AUTO_TOPUP_THRESHOLD.min ||
		threshold.units > AUTO_TOPUP_THRESHOLD.max
	) {
		return null;
	}
	return threshold.units * 60;
}
