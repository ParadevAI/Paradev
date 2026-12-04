import { billingUsesAutumn } from "@superset/auth/autumn";
import {
	knownOrganizationPlanFromAutumn,
	organizationPlanFromAutumn,
} from "@superset/auth/billing";
import { db } from "@superset/db/client";
import { subscriptions } from "@superset/db/schema";
import { organizations } from "@superset/db/schema/auth";
import {
	ACTIVE_SUBSCRIPTION_STATUSES,
	PAID_PLAN_TIERS,
	type PlanTier,
} from "@superset/shared/billing";
import {
	and,
	eq,
	exists,
	gt,
	inArray,
	or,
	type SQL,
	type SQLWrapper,
	sql,
} from "drizzle-orm";

/**
 * How long a lapsed subscription keeps its integrations. An organization that
 * comes back inside the week finds everything as it left it; after that its
 * GitHub installation is suspended and its Linear tokens revoked, and coming
 * back means connecting again.
 */
const LAPSE_GRACE = sql`now() - interval '7 days'`;

/**
 * Whether an organization's integrations sync at all: webhooks accepted,
 * tokens refreshed, backfills run, GitHub App installation unsuspended.
 *
 * Today that is "on a paying plan, or was until less than a week ago". This
 * is the one place to add a rule such as recent activity.
 *
 * This reads only the `subscriptions` table, so it misses a plan that exists
 * only in Autumn. It is a lower bound: a caller that drops work or readmits an
 * organization decides with `syncingOrganizationIds` or `organizationSyncsNow`.
 */
export function organizationSyncs(organizationId: SQLWrapper): SQL {
	return exists(
		db
			.select({ id: subscriptions.id })
			.from(subscriptions)
			.where(
				and(
					eq(subscriptions.referenceId, organizationId),
					inArray(subscriptions.plan, [...PAID_PLAN_TIERS]),
					or(
						inArray(subscriptions.status, [...ACTIVE_SUBSCRIPTION_STATUSES]),
						and(
							eq(subscriptions.status, "canceled"),
							gt(
								sql`coalesce(${subscriptions.endedAt}, ${subscriptions.periodEnd}, ${subscriptions.updatedAt})`,
								LAPSE_GRACE,
							),
						),
					),
				),
			),
	);
}

export type PlanReader = (organizationId: string) => Promise<PlanTier | null>;

const AUTUMN_READ_CONCURRENCY = 10;

/** For bulk readmits: during an Autumn outage with nothing known, an organization does not sync. */
export const failClosedPlanReader: PlanReader | null = billingUsesAutumn
	? knownOrganizationPlanFromAutumn
	: null;

/**
 * The organizations among `organizationIds` whose integrations sync. Autumn is
 * read only for the ones the `subscriptions` table does not already admit:
 * a plan with no Stripe subscription behind it has no row there.
 */
export async function syncingOrganizationIds(
	organizationIds: string[],
	readPlan: PlanReader | null = billingUsesAutumn
		? organizationPlanFromAutumn
		: null,
): Promise<Set<string>> {
	const ids = [...new Set(organizationIds)];
	if (ids.length === 0) return new Set();
	const rows = await db
		.select({ id: organizations.id })
		.from(organizations)
		.where(
			and(inArray(organizations.id, ids), organizationSyncs(organizations.id)),
		);
	const syncing = new Set(rows.map((row) => row.id));
	if (!readPlan) return syncing;

	const unpaid = ids.filter((id) => !syncing.has(id));
	for (let i = 0; i < unpaid.length; i += AUTUMN_READ_CONCURRENCY) {
		const batch = unpaid.slice(i, i + AUTUMN_READ_CONCURRENCY);
		const tiers = await Promise.all(
			batch.map((id) =>
				readPlan(id).catch((error) => {
					console.error(`[sync-policy] plan read failed for ${id}:`, error);
					return null;
				}),
			),
		);
		for (const [index, id] of batch.entries()) {
			const tier = tiers[index];
			if (tier && tier !== "free") syncing.add(id);
		}
	}
	return syncing;
}

export async function organizationSyncsNow(
	organizationId: string,
): Promise<boolean> {
	return (await syncingOrganizationIds([organizationId])).has(organizationId);
}
