import { autumnClient, billingUsesAutumn } from "@superset/auth/autumn";
import {
	paidAutumnPlanId,
	seatItem,
	setAutumnSeats,
} from "@superset/auth/billing";
import { stripeClient } from "@superset/auth/stripe";
import { db, dbWs } from "@superset/db/client";
import {
	accounts,
	agentCredentials,
	apikeys,
	automations,
	connections,
	deviceCodes,
	githubUserConnections,
	handles,
	leaderboardParticipants,
	members,
	oauthAccessTokens,
	oauthConsents,
	oauthRefreshTokens,
	organizations,
	pushDevices,
	sessions,
	subscriptions,
	teamMembers,
	userIdentities,
	users,
	v2Clients,
	v2UsersHosts,
} from "@superset/db/schema";
import { automationActorId } from "@superset/db/utils";
import { and, count, eq, isNotNull, ne } from "drizzle-orm";

import {
	deleteOrganizationCloud,
	releaseDepartingMemberCloud,
} from "../organization-teardown";
import { purgePageStorageForUser } from "../page-store";
import { deletePostHogPerson } from "../posthog-persons";

const ORGANIZATION_TEARDOWN_BUDGET_MS = 60_000;

async function deleteCustomerIfNeverCharged(customerId: string) {
	for await (const charge of stripeClient.charges.list({
		customer: customerId,
		limit: 100,
	})) {
		if (charge.status === "succeeded") return;
	}
	try {
		await stripeClient.customers.del(customerId);
	} catch (error) {
		const alreadyDeleted =
			error instanceof Error &&
			"code" in error &&
			error.code === "resource_missing";
		if (!alreadyDeleted) throw error;
	}
}

/** Hard purge — the terminal step of account deletion (grace period is
 * user-facing, see user.deleteAccount; the daily job in apps/api purges
 * accounts whose window has passed, and admin.deleteUser purges on request).
 * The PostHog person (distinct_id = user id) is deleted along with their
 * events. Sole-member orgs go too, with their Stripe subscriptions cancelled
 * first since raw org deletes bypass beforeDeleteOrganization, and their
 * Stripe customer deleted unless it was ever successfully charged (refunded
 * charges count): a paid customer and all its billing history are kept.
 * Shared orgs keep their customer and get their seat quantity decremented
 * here because the member-row FK cascade never fires afterRemoveMember. All
 * external deletions run before the tombstone transaction and treat an
 * already-deleted person or customer as done, so a purge that fails partway
 * is safe to re-run. Deliberately silent — no removal or billing emails. */
export async function purgeAccount(userId: string): Promise<void> {
	await deletePostHogPerson(userId);
	await purgePageStorageForUser(userId);

	const memberships = await db.query.members.findMany({
		where: eq(members.userId, userId),
	});
	for (const membership of memberships) {
		const [otherMembers] = await db
			.select({ value: count() })
			.from(members)
			.where(
				and(
					eq(members.organizationId, membership.organizationId),
					ne(members.userId, userId),
				),
			);
		const remainingSeats = otherMembers?.value ?? 0;

		if (remainingSeats > 0) {
			await releaseDepartingMemberCloud(membership.organizationId, userId);
			const subscription = await db.query.subscriptions.findFirst({
				where: and(
					eq(subscriptions.referenceId, membership.organizationId),
					eq(subscriptions.status, "active"),
				),
			});

			if (
				subscription?.stripeSubscriptionId &&
				subscription.plan !== "enterprise"
			) {
				const seatsOwnedByAutumn =
					billingUsesAutumn &&
					(await setAutumnSeats(membership.organizationId, remainingSeats));
				if (!seatsOwnedByAutumn) {
					const stripeSub = await stripeClient.subscriptions.retrieve(
						subscription.stripeSubscriptionId,
					);
					const itemId = seatItem(stripeSub)?.id;
					if (itemId) {
						await stripeClient.subscriptions.update(
							subscription.stripeSubscriptionId,
							{
								items: [{ id: itemId, quantity: remainingSeats }],
								proration_behavior: "create_prorations",
							},
						);
					}
				}
			}
			continue;
		}

		const organization = await db.query.organizations.findFirst({
			where: eq(organizations.id, membership.organizationId),
			columns: { id: true, stripeCustomerId: true },
		});
		const cloud = await deleteOrganizationCloud(
			membership.organizationId,
			ORGANIZATION_TEARDOWN_BUDGET_MS,
		);
		if (cloud === "queued") {
			throw new Error(
				`cloud data of ${membership.organizationId} is still being deleted`,
			);
		}
		const autumnPlanId = billingUsesAutumn
			? await paidAutumnPlanId(membership.organizationId).catch(() => null)
			: null;
		if (autumnPlanId) {
			await autumnClient.billing.update({
				customerId: membership.organizationId,
				planId: autumnPlanId,
				cancelAction: "cancel_immediately",
			});
		}
		if (organization?.stripeCustomerId) {
			const activeSubscriptions = await stripeClient.subscriptions.list({
				customer: organization.stripeCustomerId,
				status: "active",
			});
			for (const subscription of activeSubscriptions.data) {
				await stripeClient.subscriptions.cancel(subscription.id, {
					invoice_now: true,
					prorate: true,
				});
			}
			await deleteCustomerIfNeverCharged(organization.stripeCustomerId);
		}
		await db
			.delete(organizations)
			.where(eq(organizations.id, membership.organizationId));
	}

	// Tombstone rather than delete. `tasks.creator_id`,
	// `integration_connections.connected_by_user_id`,
	// `github_installations.connected_by_user_id` and
	// `automations.owner_user_id` all cascade from `auth.users`, so removing
	// the row would take an organization's tasks, its Slack and Linear
	// connections and its GitHub install with it — including for orgs the
	// loop above deliberately kept alive because other members remain.
	// neon-http has no transactions; the pooled client does.
	await dbWs.transaction(async (tx) => {
		// Everything that lets this person sign in or act on anything.
		await tx.delete(sessions).where(eq(sessions.userId, userId));
		await tx.delete(accounts).where(eq(accounts.userId, userId));
		await tx
			.delete(oauthAccessTokens)
			.where(eq(oauthAccessTokens.userId, userId));
		await tx
			.delete(oauthRefreshTokens)
			.where(eq(oauthRefreshTokens.userId, userId));
		await tx.delete(oauthConsents).where(eq(oauthConsents.userId, userId));
		await tx.delete(members).where(eq(members.userId, userId));
		await tx.delete(teamMembers).where(eq(teamMembers.userId, userId));
		await tx.delete(v2UsersHosts).where(eq(v2UsersHosts.userId, userId));
		await tx.delete(pushDevices).where(eq(pushDevices.userId, userId));
		await tx.delete(v2Clients).where(eq(v2Clients.userId, userId));
		await tx.delete(userIdentities).where(eq(userIdentities.userId, userId));
		await tx.delete(apikeys).where(eq(apikeys.referenceId, userId));
		await tx.delete(deviceCodes).where(eq(deviceCodes.userId, userId));
		await tx
			.delete(agentCredentials)
			.where(eq(agentCredentials.userId, userId));
		await tx
			.delete(githubUserConnections)
			.where(eq(githubUserConnections.userId, userId));
		await tx
			.delete(connections)
			.where(
				and(
					eq(connections.connectedByUserId, userId),
					eq(connections.ownerKind, "user"),
				),
			);

		// Deleting the handle cascades to the public profile, its awards and the
		// daily usage rows.
		await tx.delete(handles).where(eq(handles.userId, userId));
		await tx
			.delete(leaderboardParticipants)
			.where(eq(leaderboardParticipants.userId, userId));

		// Nobody else can pause a person's own Dev.
		await tx
			.update(automations)
			.set({ enabled: false })
			.where(
				and(isNotNull(automations.devAgentId), eq(automationActorId, userId)),
			);

		// The row survives so authorship still resolves, but carries nothing
		// identifying. The email is rewritten rather than blanked so it is
		// released for re-registration without breaking the unique index.
		await tx
			.update(users)
			.set({
				deletedAt: new Date(),
				name: "Deleted user",
				email: `deleted+${userId}@deleted.invalid`,
				emailVerified: false,
				image: null,
				organizationIds: [],
			})
			.where(eq(users.id, userId));
	});
}
