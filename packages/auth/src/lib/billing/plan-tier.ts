import { db } from "@superset/db/client";
import { subscriptions } from "@superset/db/schema";
import { ACTIVE_SUBSCRIPTION_STATUSES } from "@superset/shared/billing";
import { and, desc, eq, inArray } from "drizzle-orm";
import { billingUsesAutumn } from "../../autumn";
import type { OrganizationBilling } from "./autumn/billing-state";
import { confirmedOrganizationBilling } from "./autumn/plan-state";

/** The plan tier clients and PostHog see: free, pro, team, ultra, enterprise and so on. */
export function planTierOfBilling(
	billing: Pick<OrganizationBilling, "planTier" | "tier">,
): string {
	return billing.planTier ?? billing.tier;
}

export function planTierOfSubscription(
	subscription: { plan: string | null } | null | undefined,
): string {
	return subscription?.plan ?? "free";
}

/** Rejects when the tier cannot be read. */
export async function organizationPlanTier(
	organizationId: string,
): Promise<string> {
	if (billingUsesAutumn) {
		return planTierOfBilling(
			await confirmedOrganizationBilling(organizationId),
		);
	}
	const subscription = await db.query.subscriptions.findFirst({
		where: and(
			eq(subscriptions.referenceId, organizationId),
			inArray(subscriptions.status, ACTIVE_SUBSCRIPTION_STATUSES),
		),
		orderBy: desc(subscriptions.createdAt),
		columns: { plan: true },
	});
	return planTierOfSubscription(subscription);
}
