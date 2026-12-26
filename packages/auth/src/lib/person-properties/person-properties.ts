import { db } from "@superset/db/client";
import {
	type ReplayTargetingProperties,
	replayTargetingProperties,
} from "@superset/shared/posthog-person";
import { type SQL, sql } from "drizzle-orm";
import { posthog } from "../analytics";
import { organizationPlanTier } from "../billing/plan-tier";

export interface PersonTarget {
	userId: string;
	onboarded: boolean;
	organizationId: string | null;
}

interface PersonTargetRow extends Record<string, unknown> {
	user_id: string;
	onboarded: boolean;
	organization_id: string | null;
}

export interface PersonTargetFilter {
	userId?: string;
	organizationId?: string;
	afterUserId?: string;
	limit?: number;
}

/**
 * The organization is the one a new session resumes in: the last one the user
 * switched to, else the oldest membership (see load-custom-session-data).
 */
export async function readPersonTargets(
	filter: PersonTargetFilter,
): Promise<PersonTarget[]> {
	const conditions: SQL[] = [];
	if (filter.userId) conditions.push(sql`u.id = ${filter.userId}::uuid`);
	if (filter.organizationId) {
		conditions.push(
			sql`u.id IN (SELECT user_id FROM auth.members WHERE organization_id = ${filter.organizationId}::uuid)`,
		);
		conditions.push(
			sql`current_org.organization_id = ${filter.organizationId}::uuid`,
		);
	}
	if (filter.afterUserId) {
		conditions.push(sql`u.id > ${filter.afterUserId}::uuid`);
	}
	const where = conditions.length
		? sql`WHERE ${sql.join(conditions, sql` AND `)}`
		: sql``;
	const limit = filter.limit ? sql`LIMIT ${filter.limit}` : sql``;

	const result = await db.execute<PersonTargetRow>(sql`
		SELECT
			u.id AS user_id,
			u.onboarded_at IS NOT NULL AS onboarded,
			current_org.organization_id
		FROM auth.users u
		LEFT JOIN LATERAL (
			SELECT m.organization_id FROM auth.members m
			WHERE m.user_id = u.id
			ORDER BY (m.organization_id = u.last_active_organization_id) DESC NULLS LAST,
				m.created_at ASC, m.id ASC
			LIMIT 1
		) current_org ON true
		${where}
		ORDER BY u.id
		${limit}
	`);
	return result.rows.map((row) => ({
		userId: row.user_id,
		onboarded: row.onboarded,
		organizationId: row.organization_id,
	}));
}

export interface SetMessage {
	distinctId: string;
	event: "$set";
	properties: { $set: ReplayTargetingProperties };
}

export interface PersonPropertiesDeps {
	planTier: (organizationId: string) => Promise<string>;
	capture: (message: SetMessage) => void;
}

const defaultDeps: PersonPropertiesDeps = {
	planTier: organizationPlanTier,
	capture: (message) => posthog.capture(message),
};

/** Reads each organization's tier once. A tier that cannot be read is left out, not sent as free. */
export async function sendPersonProperties(
	targets: PersonTarget[],
	deps: PersonPropertiesDeps = defaultDeps,
): Promise<SetMessage[]> {
	const tiers = new Map<string, Promise<string | null>>();
	const tierOf = (organizationId: string | null) => {
		if (!organizationId) return Promise.resolve("free");
		let tier = tiers.get(organizationId);
		if (!tier) {
			tier = deps.planTier(organizationId).catch((error) => {
				console.error(
					`[person-properties] plan tier read failed for ${organizationId}`,
					error,
				);
				return null;
			});
			tiers.set(organizationId, tier);
		}
		return tier;
	};

	const messages = await Promise.all(
		targets.map(
			async (target): Promise<SetMessage> => ({
				distinctId: target.userId,
				event: "$set",
				properties: {
					$set: replayTargetingProperties({
						onboarded: target.onboarded,
						planTier: await tierOf(target.organizationId),
					}),
				},
			}),
		),
	);
	const sent = messages.filter(
		(message) => Object.keys(message.properties.$set).length > 0,
	);
	for (const message of sent) deps.capture(message);
	return sent;
}

async function syncTargets(filter: PersonTargetFilter, label: string) {
	try {
		await sendPersonProperties(await readPersonTargets(filter));
		await posthog.flush();
	} catch (error) {
		console.error(`[person-properties] sync failed for ${label}`, error);
	}
}

/** Never throws: a sign-in or onboarding must not fail because analytics did. */
export function syncUserPersonProperties(userId: string): Promise<void> {
	return syncTargets({ userId }, `user ${userId}`);
}

/** Members whose current organization this is get its new plan tier. */
export function syncOrganizationPersonProperties(
	organizationId: string,
): Promise<void> {
	return syncTargets({ organizationId }, `organization ${organizationId}`);
}
