import { z } from "zod";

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

/** `setAutoTopup` fields. Range checks run only when enabling, so turning off always saves. */
export const SET_AUTO_TOPUP_FIELDS = {
	enabled: z
		.boolean()
		.describe(
			"False turns auto top-up off and keeps the stored threshold and amount; the other fields are then ignored.",
		),
	thresholdGbHours: z.number().int().min(0).optional(),
	gbHours: z.number().int().positive().optional(),
	thresholdUsd: z
		.number()
		.min(0)
		.optional()
		.describe(
			"The threshold in dollars at the pack price, set as whole GB-minutes; instead of `thresholdGbHours`.",
		),
	amountUsd: z
		.number()
		.positive()
		.optional()
		.describe(
			"Dollars each top-up spends instead of `gbHours`: whole pack units, never more than this.",
		),
};
