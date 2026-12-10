import { billingUsesAutumn } from "@superset/auth/autumn";
import {
	type BillingCatalog,
	billingCatalog,
	type CloudUsage,
	type CreditsUsd,
	creditQuoteOf,
	creditsUsdOf,
	organizationBilling,
	seatItem,
} from "@superset/auth/billing";
import { stripeClient } from "@superset/auth/stripe";
import { db } from "@superset/db/client";
import { members, organizations, subscriptions } from "@superset/db/schema";
import {
	ACTIVE_SUBSCRIPTION_STATUSES,
	invoicePurchase,
	isActiveSubscriptionStatus,
	seatProductPlanNames,
} from "@superset/shared/billing";
import { creditQuoteSchema } from "@superset/shared/cloud-usage-api";
import type { TRPCRouterRecord } from "@trpc/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import type Stripe from "stripe";
import { z } from "zod";
import { env } from "../../env";
import { organizationEnvironmentLimit } from "../../lib/billing/plan";
import { personProcedure, userError } from "../../trpc";
import { countEnvironments } from "../environment/limit";
import { requireActiveOrgRole } from "../utils/active-org";
import { recordUpgradeIntent } from "./upgrade-nudge";
import { upgradeNudgeDeps } from "./upgrade-nudge-deps";

function subtractMonthsClamped(date: Date, months: number) {
	const result = new Date(date);
	const originalDay = result.getDate();

	result.setDate(1);
	result.setMonth(result.getMonth() - months);

	const lastDayOfTargetMonth = new Date(
		result.getFullYear(),
		result.getMonth() + 1,
		0,
	).getDate();

	result.setDate(Math.min(originalDay, lastDayOfTargetMonth));

	return result;
}

async function requireOwnerWithCustomer(ctx: {
	session: { user: { id: string } };
	activeOrganizationId: string | null;
}) {
	const activeOrgId = ctx.activeOrganizationId;
	if (!activeOrgId) {
		throw userError({
			code: "BAD_REQUEST",
			message: "No active organization",
			i18nKey: "serverError.billing.noActiveOrganization",
		});
	}

	const [member, organization] = await Promise.all([
		db.query.members.findFirst({
			where: and(
				eq(members.userId, ctx.session.user.id),
				eq(members.organizationId, activeOrgId),
			),
		}),
		db.query.organizations.findFirst({
			where: eq(organizations.id, activeOrgId),
			columns: { stripeCustomerId: true },
		}),
	]);

	if (!member || member.role !== "owner") {
		throw userError({
			code: "FORBIDDEN",
			message: "Only owners can manage billing",
			i18nKey: "serverError.billing.onlyOwnersCanManageBilling",
		});
	}

	return organization?.stripeCustomerId ?? null;
}

const EMPTY_ACTIVE_PLAN = {
	plan: "free" as const,
	autumnPlanId: null,
	planTier: "free",
	/** @deprecated TODO(2027-01-31): Stripe vocabulary; read `paymentState`. */
	status: null,
	cancelAt: null,
	scheduledPlanId: null,
	scheduledAt: null,
	periodStart: null,
	periodEnd: null,
	billingInterval: null,
	/**
	 * Free because a subscription ended, not because there never was one. The
	 * distinction has to be made here, from rows we already read: the caller
	 * uses it to decide whether to ask Stripe about an unpaid invoice, and
	 * doing that for every free organization would put a Stripe round-trip on
	 * every app load for everyone who ever paid us.
	 *
	 * @deprecated TODO(2027-01-31): read `paymentState`.
	 */
	lapsed: false,
	/** Members the organization may hold; null when there is no paid cap to show. */
	seatLimit: null as number | null,
	scheduledSeatLimit: null as number | null,
	cloudWorkspaces: false,
};

function isUnpaid(invoice: Stripe.Invoice): boolean {
	return invoice.status === "open" || invoice.status === "uncollectible";
}

/**
 * Drafts are not owed yet and voided invoices never will be; everything else
 * — paid, open, uncollectible — is part of the customer's billing history.
 */
function isBillableInvoice(invoice: Stripe.Invoice): boolean {
	return invoice.status === "paid" || isUnpaid(invoice);
}

function toInvoiceSummary(
	invoice: Stripe.Invoice,
	options: { includeHostedUrl: boolean },
) {
	return {
		id: invoice.id,
		date: invoice.created,
		status: invoice.status,
		isUnpaid: isUnpaid(invoice),
		amountPaid: invoice.amount_paid,
		// amount_due is frozen at finalization; amount_remaining is what is
		// still owed after any partial payment through the hosted invoice.
		amountDue: invoice.amount_remaining ?? invoice.amount_due,
		currency: invoice.currency,
		hostedInvoiceUrl: options.includeHostedUrl
			? invoice.hosted_invoice_url
			: null,
		dueDate: invoice.due_date,
	};
}

async function invoiceCatalog(): Promise<BillingCatalog> {
	const none = { plans: [], creditProductId: null };
	if (!billingUsesAutumn) return none;
	return billingCatalog().catch((error) => {
		console.error("[billing/invoices] plan catalog unavailable", error);
		return none;
	});
}

async function adminCloudUsage(
	ctx: Parameters<typeof requireActiveOrgRole>[0],
): Promise<CloudUsage | null> {
	const activeOrgId = ctx.activeOrganizationId;
	if (!activeOrgId) return null;
	if (!(await requireActiveOrgRole(ctx)).isAdmin) return null;
	if (!billingUsesAutumn) return null;
	return (await organizationBilling(activeOrgId)).cloudUsage ?? null;
}

/** Cloud usage is billed by a metered item on the same subscription as the seats. */
async function upcomingRenewal(organizationId: string) {
	const [row, other] = await db.query.subscriptions.findMany({
		where: and(
			eq(subscriptions.referenceId, organizationId),
			inArray(subscriptions.status, ACTIVE_SUBSCRIPTION_STATUSES),
		),
		columns: { stripeSubscriptionId: true },
		limit: 2,
	});
	if (!row?.stripeSubscriptionId || other) return null;
	if (billingUsesAutumn) {
		const billing = await organizationBilling(organizationId);
		if (billing.scheduledPlanId || billing.cancelAt) return null;
	}
	try {
		const subscription = await stripeClient.subscriptions.retrieve(
			row.stripeSubscriptionId,
		);
		const seats = seatItem(subscription);
		if (
			!seats ||
			seats.price.recurring?.usage_type === "metered" ||
			subscription.status !== "active" ||
			subscription.cancel_at ||
			subscription.cancel_at_period_end ||
			subscription.schedule
		) {
			return null;
		}
		const meteredItems = new Set(
			subscription.items.data
				.filter((item) => item.price.recurring?.usage_type === "metered")
				.map((item) => item.id),
		);
		const preview = await stripeClient.invoices.createPreview({
			subscription: subscription.id,
		});
		const isSeatRenewal = (line: Stripe.InvoiceLineItem) => {
			const details = line.parent?.subscription_item_details;
			return (
				details?.subscription_item === seats.id &&
				!details.proration &&
				line.period.start === seats.current_period_end
			);
		};
		const isUnusedMeter = (line: Stripe.InvoiceLineItem) => {
			const item = line.parent?.subscription_item_details?.subscription_item;
			return !!item && meteredItems.has(item) && line.amount === 0;
		};
		const lines = preview.lines.data;
		if (
			preview.lines.has_more ||
			preview.starting_balance !== 0 ||
			!lines.some(isSeatRenewal) ||
			!lines.every((line) => isSeatRenewal(line) || isUnusedMeter(line))
		) {
			return null;
		}
		return {
			amountDue: preview.amount_due,
			currency: preview.currency,
			date: new Date(seats.current_period_end * 1000),
			plusUsage: meteredItems.size > 0,
		};
	} catch (error) {
		console.error("[billing/upcomingCharge] Preview failed:", error);
		return null;
	}
}

async function isBillingOwner(userId: string, organizationId: string) {
	const member = await db.query.members.findFirst({
		where: and(
			eq(members.userId, userId),
			eq(members.organizationId, organizationId),
		),
	});
	return member?.role === "owner";
}

export const billingRouter = {
	recordUpgradeIntent: personProcedure
		.input(z.object({ feature: z.string().trim().min(1).max(64) }))
		.mutation(async ({ ctx, input }) => {
			await recordUpgradeIntent(
				{
					user: ctx.session.user,
					organizationId: ctx.activeOrganizationId,
					feature: input.feature,
				},
				upgradeNudgeDeps,
			);
			return { ok: true as const };
		}),

	activePlan: personProcedure.query(async ({ ctx }) => {
		const activeOrgId = ctx.activeOrganizationId;
		const billingProvider = billingUsesAutumn
			? ("autumn" as const)
			: ("stripe" as const);
		if (!activeOrgId) {
			return { ...EMPTY_ACTIVE_PLAN, organizationId: null, billingProvider };
		}

		if (billingUsesAutumn) {
			const billing = await organizationBilling(activeOrgId);
			const date = (value: string | null) => (value ? new Date(value) : null);
			return {
				organizationId: activeOrgId,
				plan: billing.tier,
				autumnPlanId: billing.autumnPlanId ?? null,
				planTier: billing.planTier ?? billing.tier,
				status: billing.status,
				cancelAt: date(billing.cancelAt),
				scheduledPlanId: billing.scheduledPlanId ?? null,
				scheduledAt: date(billing.scheduledAt ?? null),
				periodStart: date(billing.periodStart),
				periodEnd: date(billing.periodEnd),
				billingInterval: billing.billingInterval,
				lapsed: billing.lapsed,
				paymentState: billing.paymentState,
				seatLimit: billing.seatLimit ?? null,
				scheduledSeatLimit: billing.scheduledSeatLimit ?? null,
				cloudWorkspaces: billing.cloudWorkspaces,
				billingProvider,
			};
		}

		const subscription = await db.query.subscriptions.findFirst({
			where: and(
				eq(subscriptions.referenceId, activeOrgId),
				inArray(subscriptions.status, ACTIVE_SUBSCRIPTION_STATUSES),
			),
			orderBy: desc(subscriptions.createdAt),
		});

		if (!subscription) {
			const previous = await db.query.subscriptions.findFirst({
				where: eq(subscriptions.referenceId, activeOrgId),
				orderBy: desc(subscriptions.createdAt),
				columns: { status: true },
			});

			// `unpaid` as well as `canceled`: which one Stripe lands on after it
			// stops retrying is a dashboard setting, and checking only for
			// `canceled` would make this silently stop working if that changed.
			// `incomplete` is excluded on purpose — that subscription never began.
			return {
				...EMPTY_ACTIVE_PLAN,
				organizationId: activeOrgId,
				lapsed:
					previous?.status === "canceled" || previous?.status === "unpaid",
				billingProvider,
			};
		}

		return {
			organizationId: activeOrgId,
			plan: subscription.plan,
			autumnPlanId: null,
			planTier: subscription.plan ?? "free",
			status: subscription.status,
			cancelAt: subscription.cancelAt,
			scheduledPlanId: null,
			scheduledAt: null,
			periodStart: subscription.periodStart,
			periodEnd: subscription.periodEnd,
			billingInterval: subscription.billingInterval,
			lapsed: false,
			seatLimit: null,
			scheduledSeatLimit: null,
			cloudWorkspaces: false,
			billingProvider,
		};
	}),

	cloudUsage: personProcedure.query(
		async ({
			ctx,
		}): Promise<(CloudUsage & { creditsUsd: CreditsUsd }) | null> => {
			const cloudUsage = await adminCloudUsage(ctx);
			return (
				cloudUsage && { ...cloudUsage, creditsUsd: creditsUsdOf(cloudUsage) }
			);
		},
	),

	creditQuote: personProcedure
		.input(z.object({ usd: z.number().min(0).max(1_000_000) }))
		.output(creditQuoteSchema)
		.query(async ({ ctx, input }) => {
			const cloudUsage = await adminCloudUsage(ctx);
			return cloudUsage && creditQuoteOf(cloudUsage, input.usd);
		}),

	upcomingCharge: personProcedure.query(async ({ ctx }) => {
		const { organizationId, isAdmin } = await requireActiveOrgRole(ctx);
		if (!isAdmin) return null;
		return upcomingRenewal(organizationId);
	}),

	environmentUsage: personProcedure.query(
		async ({ ctx }): Promise<{ used: number; limit: number | null } | null> => {
			const activeOrgId = ctx.activeOrganizationId;
			if (!activeOrgId) return null;
			const [limit, used] = await Promise.all([
				organizationEnvironmentLimit(activeOrgId),
				countEnvironments(activeOrgId),
			]);
			return {
				used,
				limit: limit === Number.POSITIVE_INFINITY ? null : limit,
			};
		},
	),

	invoices: personProcedure.query(async ({ ctx }) => {
		const activeOrgId = ctx.activeOrganizationId;
		if (!activeOrgId) {
			throw userError({
				code: "BAD_REQUEST",
				message: "No active organization",
				i18nKey: "serverError.billing.noActiveOrganization",
			});
		}

		const organization = await db.query.organizations.findFirst({
			where: eq(organizations.id, activeOrgId),
			columns: { stripeCustomerId: true },
		});

		if (!organization?.stripeCustomerId) {
			return [];
		}

		const twelveMonthsAgo = subtractMonthsClamped(new Date(), 12);

		const [invoiceList, isOwner, catalog] = await Promise.all([
			stripeClient.invoices.list({
				customer: organization.stripeCustomerId,
				limit: 100,
				created: { gte: Math.floor(twelveMonthsAgo.getTime() / 1000) },
			}),
			isBillingOwner(ctx.session.user.id, activeOrgId),
			invoiceCatalog(),
		]);
		const seatPlanNames = seatProductPlanNames(catalog.plans);
		return invoiceList.data
			.filter(isBillableInvoice)
			.sort((a, b) => b.created - a.created)
			.map((invoice) => ({
				...toInvoiceSummary(invoice, { includeHostedUrl: isOwner }),
				purchase: invoicePurchase(
					invoice,
					seatPlanNames,
					catalog.creditProductId,
				),
			}));
	}),

	/**
	 * The invoice a failed payment is about. Drives the amount and the direct
	 * "Pay now" link on the payment-failure surfaces, which otherwise can only
	 * say that something failed.
	 */
	outstandingInvoice: personProcedure.query(async ({ ctx }) => {
		const activeOrgId = ctx.activeOrganizationId;
		if (!activeOrgId) {
			throw userError({
				code: "BAD_REQUEST",
				message: "No active organization",
				i18nKey: "serverError.billing.noActiveOrganization",
			});
		}

		const organization = await db.query.organizations.findFirst({
			where: eq(organizations.id, activeOrgId),
			columns: { stripeCustomerId: true },
		});

		if (!organization?.stripeCustomerId) {
			return null;
		}

		const invoiceList = await stripeClient.invoices.list({
			customer: organization.stripeCustomerId,
			limit: 20,
		});

		const unpaid = invoiceList.data
			.filter(isUnpaid)
			.sort((a, b) => b.created - a.created)[0];

		if (!unpaid) return null;

		const isOwner = await isBillingOwner(ctx.session.user.id, activeOrgId);
		return toInvoiceSummary(unpaid, { includeHostedUrl: isOwner });
	}),

	details: personProcedure.query(async ({ ctx }) => {
		const stripeCustomerId = await requireOwnerWithCustomer(ctx);
		if (!stripeCustomerId) return null;

		const [customer, taxIds] = await Promise.all([
			stripeClient.customers.retrieve(stripeCustomerId, {
				expand: [
					"invoice_settings.default_payment_method",
					"subscriptions.data.default_payment_method",
				],
			}),
			stripeClient.customers.listTaxIds(stripeCustomerId, { limit: 1 }),
		]);

		if ((customer as Stripe.DeletedCustomer).deleted) return null;

		const { name, email, address, invoice_settings, subscriptions } =
			customer as Stripe.Customer;
		// Stripe charges a subscription invoice with the subscription's default first.
		const subscriptionDefault = subscriptions?.data.find(
			(subscription) =>
				isActiveSubscriptionStatus(subscription.status) &&
				subscription.default_payment_method,
		)?.default_payment_method;
		const pm = (subscriptionDefault ??
			invoice_settings.default_payment_method ??
			null) as Stripe.PaymentMethod | null;
		const taxId = taxIds.data[0] ?? null;

		function getPaymentMethodSummary(pm: Stripe.PaymentMethod | null) {
			if (!pm) return null;
			if (pm.card) {
				return {
					type: "card" as const,
					brand: pm.card.brand,
					last4: pm.card.last4,
				};
			}
			if (pm.link) {
				return { type: "link" as const, brand: "Link", last4: null };
			}
			if (pm.us_bank_account) {
				return {
					type: "bank" as const,
					brand: pm.us_bank_account.bank_name ?? "Bank account",
					last4: pm.us_bank_account.last4 ?? null,
				};
			}
			return { type: pm.type as string, brand: pm.type, last4: null };
		}

		return {
			name: name ?? null,
			email: email ?? null,
			address: address
				? {
						line1: address.line1,
						line2: address.line2,
						city: address.city,
						state: address.state,
						postalCode: address.postal_code,
						country: address.country,
					}
				: null,
			paymentMethod: getPaymentMethodSummary(pm),
			taxId: taxId ? { type: taxId.type, value: taxId.value } : null,
		};
	}),

	portal: personProcedure
		.input(
			z.object({
				flowType: z
					.enum(["payment_method_update", "general"])
					.optional()
					.default("general"),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const stripeCustomerId = await requireOwnerWithCustomer(ctx);
			if (!stripeCustomerId) {
				throw userError({
					code: "BAD_REQUEST",
					message: "No Stripe customer found",
					i18nKey: "serverError.billing.noStripeCustomerFound",
				});
			}

			const portalSession = await stripeClient.billingPortal.sessions.create({
				customer: stripeCustomerId,
				return_url: `${env.NEXT_PUBLIC_WEB_URL}/settings/billing`,
				...(input.flowType === "payment_method_update" && {
					flow_data: { type: "payment_method_update" as const },
				}),
			});

			return { url: portalSession.url };
		}),
} satisfies TRPCRouterRecord;
