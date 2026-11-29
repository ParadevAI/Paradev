import { autumnClient, billingUsesAutumn } from "@superset/auth/autumn";
import {
	getOrganizationBillingRecipients,
	paidAutumnPlanId,
	seatItem,
	setAutumnSeats,
} from "@superset/auth/billing";
import { stripeClient } from "@superset/auth/stripe";
import { db, dbWs } from "@superset/db/client";
import {
	accounts,
	members,
	oauthAccessTokens,
	oauthConsents,
	oauthRefreshTokens,
	organizations,
	sessions,
	subscriptions,
	teamMembers,
	userIdentities,
	users,
	v2Clients,
	v2UsersHosts,
} from "@superset/db/schema";
import { and, count, eq, ne } from "drizzle-orm";
import type Stripe from "stripe";

import { settleOrganizationNow } from "../../router/cloud-workspace/meter";
import { purgePageStorageForUser } from "../page-store";
import { deletePostHogPerson } from "../posthog-persons";

function isResourceMissing(error: unknown) {
	return (
		error instanceof Error &&
		"code" in error &&
		error.code === "resource_missing"
	);
}

async function ignoreResourceMissing(work: () => Promise<unknown>) {
	try {
		await work();
	} catch (error) {
		if (!isResourceMissing(error)) throw error;
	}
}

async function listPaymentMethods(customerId: string) {
	const paymentMethods: Stripe.PaymentMethod[] = [];
	for await (const paymentMethod of stripeClient.customers.listPaymentMethods(
		customerId,
		{ limit: 100 },
	)) {
		paymentMethods.push(paymentMethod);
	}
	return paymentMethods;
}

async function detachPaymentMethods(paymentMethods: Stripe.PaymentMethod[]) {
	for (const paymentMethod of paymentMethods) {
		await ignoreResourceMissing(() =>
			stripeClient.paymentMethods.detach(paymentMethod.id),
		);
	}
}

async function wasEverCharged(customerId: string) {
	for await (const charge of stripeClient.charges.list({
		customer: customerId,
		limit: 100,
	})) {
		if (charge.status === "succeeded") return true;
	}
	return false;
}

async function releaseSoleCustomer(customerId: string) {
	if (!(await wasEverCharged(customerId))) {
		await ignoreResourceMissing(() => stripeClient.customers.del(customerId));
		return;
	}
	await ignoreResourceMissing(async () => {
		await detachPaymentMethods(await listPaymentMethods(customerId));
		await stripeClient.customers.update(customerId, {
			email: "",
			name: "",
			individual_name: "",
			phone: "",
			address: "",
			shipping: "",
		});
	});
}

async function releaseSharedCustomer({
	customerId,
	organizationId,
	userId,
	email,
}: {
	customerId: string;
	organizationId: string;
	userId: string;
	email: string | null;
}) {
	await ignoreResourceMissing(async () => {
		const defaultsOfTheirSubscriptions = new Set<string>();
		for await (const subscription of stripeClient.subscriptions.list({
			customer: customerId,
			status: "all",
			limit: 100,
		})) {
			const paymentMethod = subscription.default_payment_method;
			if (subscription.metadata?.userId === userId && paymentMethod) {
				defaultsOfTheirSubscriptions.add(
					typeof paymentMethod === "string" ? paymentMethod : paymentMethod.id,
				);
			}
		}
		const paymentMethods = await listPaymentMethods(customerId);
		await detachPaymentMethods(
			paymentMethods.filter(
				(paymentMethod) =>
					defaultsOfTheirSubscriptions.has(paymentMethod.id) ||
					(email !== null &&
						paymentMethod.billing_details.email?.toLowerCase() === email),
			),
		);

		const customer = await stripeClient.customers.retrieve(customerId);
		if (customer.deleted || email === null) return;
		if (customer.email?.toLowerCase() !== email) return;
		const recipients = await getOrganizationBillingRecipients(organizationId);
		const nextRecipient = recipients
			.filter((recipient) => recipient.id !== userId)
			.sort(
				(a, b) => Number(b.role === "owner") - Number(a.role === "owner"),
			)[0];
		await stripeClient.customers.update(customerId, {
			email: nextRecipient?.email ?? "",
		});
	});
}

/** Hard purge — the terminal step of account deletion (grace period is
 * user-facing, see user.deleteAccount; the daily job in apps/api purges
 * accounts whose window has passed, and admin.deleteUser purges on request).
 * The PostHog person (distinct_id = user id) is deleted along with their
 * events. Sole-member orgs go too, with their Stripe subscriptions cancelled
 * first since raw org deletes bypass beforeDeleteOrganization, and their
 * Stripe customer deleted unless it was ever successfully charged (refunded
 * charges count). A charged customer is kept with its invoices and charges,
 * but loses every payment method and its email, name, phone and address.
 * Shared orgs keep their customer and subscription and get their seat
 * quantity decremented here because the member-row FK cascade never fires
 * afterRemoveMember. The person's payment methods are detached from a shared
 * customer: those whose billing email is theirs, and the defaults of
 * subscriptions they started. A customer email that is theirs moves to a
 * remaining billing recipient, an owner first, or is cleared. All external
 * work runs before the tombstone transaction, which rewrites the email this
 * matching needs, and treats an already-deleted person, customer or payment
 * method as done, so a purge that fails partway is safe to re-run.
 * Deliberately silent — no removal or billing emails. */
export async function purgeAccount(userId: string): Promise<void> {
	const user = await db.query.users.findFirst({
		where: eq(users.id, userId),
		columns: { email: true },
	});
	const email = user?.email.toLowerCase() ?? null;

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
		const organization = await db.query.organizations.findFirst({
			where: eq(organizations.id, membership.organizationId),
			columns: { id: true, stripeCustomerId: true },
		});

		if (remainingSeats > 0) {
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
			if (organization?.stripeCustomerId) {
				await releaseSharedCustomer({
					customerId: organization.stripeCustomerId,
					organizationId: membership.organizationId,
					userId,
					email,
				});
			}
			continue;
		}

		await settleOrganizationNow(membership.organizationId).catch((error) =>
			console.error(
				`[account-purge] final box usage of ${membership.organizationId} not settled`,
				error,
			),
		);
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
			await releaseSoleCustomer(organization.stripeCustomerId);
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
		await tx.delete(v2Clients).where(eq(v2Clients.userId, userId));
		await tx.delete(userIdentities).where(eq(userIdentities.userId, userId));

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
