import { autumnRest, billingUsesAutumn } from "@superset/auth/autumn";
import {
	type CloudUsage,
	type CreditsUsd,
	catalogAutumnPlans,
	creditQuoteOf,
	creditsUsdOf,
	organizationBilling,
} from "@superset/auth/billing";
import { stripeClient } from "@superset/auth/stripe";
import { db } from "@superset/db/client";
import { members, organizations, subscriptions } from "@superset/db/schema";
import {
	ACTIVE_SUBSCRIPTION_STATUSES,
	type AutumnCatalogPlan,
	BOX_GB_MINUTES_FEATURE_ID,
	isActiveSubscriptionStatus,
	PLAN_METADATA,
	planCatalogFromAutumn,
	seatLicensePlan,
	seatPriceOf,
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

function seatProductPlanNames(plans: AutumnCatalogPlan[]) {
	const familyNames = new Map(
		planCatalogFromAutumn(plans).map((family) => [family.family, family.name]),
	);
	const names = new Map<string, string | null>();
	for (const plan of plans) {
		const name = familyNames.get(
			plan.metadata?.[PLAN_METADATA.family] as string,
		);
		const license = seatLicensePlan(plan, plans);
		const product = license
			? license.stripeProductId
			: seatPriceOf(plan, plans) && plan.stripeProductId;
		if (!name || !product) continue;
		const known = names.get(product);
		names.set(product, known === undefined || known === name ? name : null);
	}
	return names;
}

/**
 * Only subscription invoices carry the seat count as a line quantity; Autumn's
 * one-off invoice for a mid-period seat change does not.
 */
function planPurchase(
	invoice: Stripe.Invoice,
	seatPlanNames: Map<string, string | null>,
) {
	if (!invoice.billing_reason?.startsWith("subscription")) return null;
	if (invoice.lines.has_more) return null;
	const seatLines = invoice.lines.data.flatMap((line) => {
		const product = line.pricing?.price_details?.product;
		const planName = product ? seatPlanNames.get(product) : undefined;
		return planName === undefined || line.amount < 0
			? []
			: [{ planName, seats: line.quantity }];
	});
	const planNames = new Set(seatLines.map((line) => line.planName));
	const seatCounts = new Set(seatLines.map((line) => line.seats));
	const [planName] = planNames;
	const [seats] = seatCounts;
	if (planNames.size !== 1 || seatCounts.size !== 1 || !planName || !seats) {
		return null;
	}
	return { kind: "plan" as const, planName, seats };
}

/** Autumn bills bought credit and auto top-ups alike, so both are a credit purchase. */
function isCreditPurchase(
	invoice: Stripe.Invoice,
	creditProductId: string | null,
): boolean {
	return (
		creditProductId !== null &&
		invoice.billing_reason === "manual" &&
		!invoice.parent?.subscription_details &&
		!invoice.lines.has_more &&
		invoice.lines.data.length > 0 &&
		invoice.lines.data.every(
			(line) => line.pricing?.price_details?.product === creditProductId,
		)
	);
}

function invoicePurchase(
	invoice: Stripe.Invoice,
	labels: Awaited<ReturnType<typeof invoiceLabels>>,
) {
	if (isCreditPurchase(invoice, labels.creditProductId)) {
		return { kind: "credits" as const };
	}
	return planPurchase(invoice, labels.seatPlanNames);
}

async function invoiceLabels() {
	const none = {
		seatPlanNames: new Map<string, string | null>(),
		creditProductId: null,
	};
	if (!billingUsesAutumn) return none;
	const [plans, creditFeature] = await Promise.all([
		catalogAutumnPlans().catch((error) => {
			console.error("[billing/invoices] plan catalog unavailable", error);
			return [];
		}),
		autumnRest<{
			processors?: { stripe?: { product_id?: string | null } | null } | null;
		}>("features.get", { feature_id: BOX_GB_MINUTES_FEATURE_ID }).catch(
			(error) => {
				console.error("[billing/invoices] credit feature unavailable", error);
				return null;
			},
		),
	]);
	return {
		seatPlanNames: seatProductPlanNames(plans),
		creditProductId: creditFeature?.processors?.stripe?.product_id ?? null,
	};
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

		const [invoiceList, isOwner, labels] = await Promise.all([
			stripeClient.invoices.list({
				customer: organization.stripeCustomerId,
				limit: 100,
				created: { gte: Math.floor(twelveMonthsAgo.getTime() / 1000) },
			}),
			isBillingOwner(ctx.session.user.id, activeOrgId),
			invoiceLabels(),
		]);
		return invoiceList.data
			.filter(isBillableInvoice)
			.sort((a, b) => b.created - a.created)
			.map((invoice) => ({
				...toInvoiceSummary(invoice, { includeHostedUrl: isOwner }),
				purchase: invoicePurchase(invoice, labels),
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
