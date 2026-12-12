import { db } from "@superset/db/client";
import { members, subscriptions } from "@superset/db/schema";
import {
	ACTIVE_CPU_MINUTES_FEATURE_ID,
	BOX_GB_MINUTES_FEATURE_ID,
	GB_HOUR_PURCHASE,
	type GbHourPack,
	gbHourPack,
	gbHourPurchase,
	gbHourPurchaseForUsd,
	memberCapOf,
} from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import type { BetterAuthPlugin } from "better-auth";
import {
	APIError,
	createAuthEndpoint,
	originCheck,
	sessionMiddleware,
} from "better-auth/api";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { autumnClient, billingUsesAutumn } from "../../../autumn";
import { countBillableSeats, countMembers } from "../../../utils/billing";
import { withOrganizationMembersLock } from "../../organization-members-lock";
import { isAwsMarketplaceOrganization } from "../aws-marketplace/organization";
import {
	currentPlanIdForLegacy,
	isProFamilyPlan,
	LEGACY_CLIENT_PLAN_IDS,
} from "../legacy/plan-ids";
import {
	catalogAutumnPlans,
	isSelfServePlan,
	seatIntervalFor,
} from "./catalog";
import {
	ensureAutumnCustomer,
	getAutumnCustomer,
	heldAutumnPlanId,
} from "./customer";
import { paidPlanIdFromFlags } from "./entitlements";
import { invalidateOrganizationBilling } from "./plan-state";
import { syncOrganizationSubscription } from "./projection";
import {
	ADMIN_EXPAND,
	autoTopupThresholdGbMinutes,
	type BillingRole,
	carryOverCloudUsage,
	checkoutSessionParams,
	OWNER_EXPAND,
	ROUTE_ROLES,
	STRIPE_BILLED_ROUTES,
} from "./routes-policy";
import {
	PLAN_SEAT_LIMIT_EXCEEDED,
	planSeatRefusal,
	seatRefusalError,
} from "./seat-limit";
import { yearlyChangeStart } from "./seat-policy";
import { seatPurchase } from "./seats";

interface SessionContext {
	context: {
		session: {
			user: { id: string };
			session: { activeOrganizationId?: string | null };
		};
	};
}

const organizationBody = { organizationId: z.string().uuid().optional() };

async function billingCaller(
	ctx: unknown,
	route: keyof typeof ROUTE_ROLES,
): Promise<{ organizationId: string; userId: string; role: BillingRole }> {
	if (!billingUsesAutumn) throw new APIError("NOT_FOUND");
	const { context, body } = ctx as SessionContext & {
		body?: { organizationId?: string };
	};
	const { session } = context;
	const organizationId =
		body?.organizationId ?? session.session.activeOrganizationId;
	if (!organizationId) {
		throw new APIError("BAD_REQUEST", {
			message: "No active organization selected",
		});
	}
	const member = await db.query.members.findFirst({
		where: and(
			eq(members.userId, session.user.id),
			eq(members.organizationId, organizationId),
		),
		columns: { role: true },
	});
	const role = member?.role as BillingRole | undefined;
	if (!role || !(ROUTE_ROLES[route] as readonly BillingRole[]).includes(role)) {
		throw new APIError("FORBIDDEN", {
			message: "You don't have permission to manage billing",
		});
	}
	if (
		STRIPE_BILLED_ROUTES.has(route) &&
		(await isAwsMarketplaceOrganization(organizationId))
	) {
		throw new APIError("FORBIDDEN", {
			message:
				"This organization is billed through AWS Marketplace. Change its plan or seats in AWS Marketplace.",
		});
	}
	return { organizationId, userId: session.user.id, role };
}

async function refuseEnterprise(planId: string): Promise<void> {
	if (!(await isSelfServePlan(planId))) {
		throw new APIError("FORBIDDEN", {
			message: `Enterprise subscriptions are managed by admins. Contact ${COMPANY.SUPPORT_EMAIL}.`,
		});
	}
}

/** Refuses a plan whose member cap the organization is already over. */
export async function refuseOversizedPlan(
	organizationId: string,
	planId: string,
): Promise<void> {
	const [customer, plans, memberCount] = await Promise.all([
		ensureAutumnCustomer(organizationId),
		catalogAutumnPlans(),
		countMembers(organizationId),
	]);
	const refusal = planSeatRefusal(
		memberCapOf(
			plans.find((plan) => plan.id === planId)?.metadata,
			customer.metadata,
		),
		memberCount,
	);
	if (refusal) {
		throw seatRefusalError("BAD_REQUEST", PLAN_SEAT_LIMIT_EXCEEDED, refusal);
	}
}

async function subscribedPlanId(
	organizationId: string,
	planId: string,
): Promise<string> {
	if (!LEGACY_CLIENT_PLAN_IDS.includes(planId)) {
		await refuseEnterprise(planId);
		return planId;
	}
	const [held, plans] = await Promise.all([
		heldAutumnPlanId(organizationId),
		catalogAutumnPlans(),
	]);
	if (!held || !isProFamilyPlan(held, plans)) {
		throw new APIError("BAD_REQUEST", {
			message: "Update the app to change this plan.",
		});
	}
	return held;
}

async function currentPack(organizationId: string) {
	const customer = await getAutumnCustomer(organizationId);
	const planId = paidPlanIdFromFlags(customer.flags);
	const subscribed = customer.subscriptions.find(
		(subscription) =>
			subscription.planId === planId && subscription.status !== "scheduled",
	)?.plan;
	const pack = subscribed ? gbHourPack(subscribed) : null;
	if (!planId || !pack) {
		throw new APIError("BAD_REQUEST", {
			message: "This plan does not sell extra cloud GB-hours.",
		});
	}
	return { planId, pack };
}

/** Exactly one of a dollar field and the GB-hour field it replaces. */
function oneOf(
	usdField: string,
	unitsField: string,
	usd: number | undefined,
	units: number | undefined,
): { usd: number; units?: undefined } | { usd?: undefined; units: number } {
	if (usd !== undefined && units !== undefined) {
		throw new APIError("BAD_REQUEST", {
			message: `Send ${usdField} or ${unitsField}, not both.`,
		});
	}
	if (usd !== undefined) return { usd };
	if (units !== undefined) return { units };
	throw new APIError("BAD_REQUEST", {
		message: `Send ${usdField} or ${unitsField}.`,
	});
}

function requirePurchase(purchase: GbHourPack | null): GbHourPack {
	if (!purchase) {
		throw new APIError("BAD_REQUEST", {
			message: "Choose an amount within the purchase range.",
		});
	}
	return purchase;
}

export async function yearlyRenewalStart(
	organizationId: string,
	planId: string,
	preview: () => Promise<{
		incoming: { planId: string; effectiveAt: number | null }[];
	}>,
): Promise<number | undefined> {
	const customer = await getAutumnCustomer(organizationId);
	const currentPlanId = paidPlanIdFromFlags(customer.flags);
	if (!currentPlanId || currentPlanId === planId) return undefined;
	if ((await seatIntervalFor(currentPlanId)) !== "year") return undefined;
	const active = customer.subscriptions.find(
		(subscription) =>
			subscription.planId === currentPlanId &&
			subscription.status !== "scheduled",
	);
	const scheduledAt = (await preview()).incoming.find(
		(item) => item.planId === planId,
	)?.effectiveAt;
	return (
		yearlyChangeStart({
			scheduledAt,
			seatInterval: "year",
			startedAt: active?.startedAt,
			currentPeriodEnd: active?.currentPeriodEnd,
			now: Date.now(),
		}) ?? undefined
	);
}

async function afterPlanChange(organizationId: string): Promise<void> {
	await invalidateOrganizationBilling(organizationId);
	await syncOrganizationSubscription(organizationId).catch((error) =>
		console.error(`[billing/routes] sync of ${organizationId} failed`, error),
	);
}

/**
 * Autumn's checkout, plan and usage routes under /api/auth/autumn/*, with our
 * owner/admin rules. Bodies are whitelisted: the customer, seats and checkout
 * settings come from the server, never from the client.
 */
export const autumnBillingRoutes = {
	id: "autumn-billing",
	endpoints: {
		autumnAttach: createAuthEndpoint(
			"/autumn/attach",
			{
				method: "POST",
				body: z.object({
					...organizationBody,
					planId: z.string().min(1),
					currentPlanId: z.string().nullable().optional(),
					successUrl: z.string().min(1),
					cancelUrl: z.string().optional(),
					confirmed: z.boolean().optional(),
				}),
				use: [
					sessionMiddleware,
					originCheck((ctx) => [ctx.body.successUrl, ctx.body.cancelUrl]),
				],
			},
			async (ctx) => {
				const caller = await billingCaller(ctx, "attach");
				const plans = await catalogAutumnPlans();
				const planId =
					ctx.body.currentPlanId === undefined
						? currentPlanIdForLegacy(ctx.body.planId, plans)
						: ctx.body.planId;
				await refuseEnterprise(planId);
				const [stripeSubscription, autumnPlanId] = await Promise.all([
					db.query.subscriptions.findFirst({
						where: and(
							eq(subscriptions.referenceId, caller.organizationId),
							inArray(subscriptions.status, ["active", "trialing"]),
						),
						columns: { plan: true },
					}),
					heldAutumnPlanId(caller.organizationId),
				]);
				if (
					stripeSubscription?.plan === "enterprise" ||
					(autumnPlanId &&
						!LEGACY_CLIENT_PLAN_IDS.includes(autumnPlanId) &&
						!(await isSelfServePlan(autumnPlanId)))
				) {
					await refuseEnterprise("enterprise");
				}
				if (stripeSubscription && !autumnPlanId) {
					throw new APIError("BAD_REQUEST", {
						message:
							"This organization already has a subscription. Change it from the billing portal.",
					});
				}
				if (
					ctx.body.currentPlanId === undefined
						? autumnPlanId && !isProFamilyPlan(autumnPlanId, plans)
						: ctx.body.currentPlanId !== autumnPlanId
				) {
					await invalidateOrganizationBilling(caller.organizationId);
					throw new APIError("BAD_REQUEST", {
						message:
							ctx.body.currentPlanId === undefined
								? "Update the app to change this plan."
								: "This organization's plan changed. Reload billing and try again.",
					});
				}
				const carryOver = carryOverCloudUsage(autumnPlanId, planId, plans);
				const result = await withOrganizationMembersLock(
					caller.organizationId,
					async () => {
						const seats = Math.max(
							1,
							await countBillableSeats(caller.organizationId),
						);
						await refuseOversizedPlan(caller.organizationId, planId);
						const purchase = await seatPurchase(planId, seats);
						const startsAt = await yearlyRenewalStart(
							caller.organizationId,
							planId,
							() =>
								autumnClient.billing.previewAttach({
									customerId: caller.organizationId,
									planId,
									...purchase.quantities,
									...carryOver,
								}),
						);
						return autumnClient.billing.attach({
							customerId: caller.organizationId,
							planId,
							...purchase.quantities,
							...carryOver,
							...(startsAt && { startsAt }),
							successUrl: ctx.body.successUrl,
							redirectMode: ctx.body.confirmed ? "if_required" : "always",
							checkoutSessionParams: checkoutSessionParams({
								yearly: purchase.yearly,
								organizationId: caller.organizationId,
								userId: caller.userId,
								cancelUrl: ctx.body.cancelUrl,
							}),
						});
					},
				);
				if (!result.paymentUrl) await afterPlanChange(caller.organizationId);
				return ctx.json(result);
			},
		),
		autumnBuyGbHours: createAuthEndpoint(
			"/autumn/buyGbHours",
			{
				method: "POST",
				body: z.object({
					...organizationBody,
					gbHours: z
						.number()
						.int()
						.min(GB_HOUR_PURCHASE.min)
						.max(GB_HOUR_PURCHASE.max)
						.optional(),
					usd: z
						.number()
						.positive()
						.optional()
						.describe(
							"Dollars to spend instead of `gbHours`: whole pack units, never more than this.",
						),
				}),
				use: [sessionMiddleware],
			},
			async (ctx) => {
				const caller = await billingCaller(ctx, "buyGbHours");
				const { planId, pack } = await currentPack(caller.organizationId);
				const amount = oneOf("usd", "gbHours", ctx.body.usd, ctx.body.gbHours);
				const purchase = requirePurchase(
					amount.usd !== undefined
						? gbHourPurchaseForUsd(pack, amount.usd)
						: gbHourPurchase(pack, amount.units),
				);
				const result = await autumnClient.billing.update({
					customerId: caller.organizationId,
					planId,
					featureQuantities: [
						{
							featureId: BOX_GB_MINUTES_FEATURE_ID,
							quantity: purchase.gbMinutes,
						},
					],
				});
				await invalidateOrganizationBilling(caller.organizationId);
				return ctx.json(result);
			},
		),
		autumnSetAutoTopup: createAuthEndpoint(
			"/autumn/setAutoTopup",
			{
				method: "POST",
				body: z.object({
					...organizationBody,
					enabled: z
						.boolean()
						.describe(
							"False turns auto top-up off and keeps the stored threshold and amount; the other fields are then ignored.",
						),
					thresholdGbHours: z.number().int().optional(),
					gbHours: z.number().int().positive().optional(),
					thresholdUsd: z
						.number()
						.positive()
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
				}),
				use: [sessionMiddleware],
			},
			async (ctx) => {
				const caller = await billingCaller(ctx, "setAutoTopup");
				const { body } = ctx;
				if (!body.enabled) {
					const customer = await getAutumnCustomer(caller.organizationId);
					const autoTopups = customer.billingControls?.autoTopups ?? [];
					const entry = autoTopups.find(
						(item) => item.featureId === BOX_GB_MINUTES_FEATURE_ID,
					);
					if (!entry?.enabled) return ctx.json({ autoTopups });
					const result = await autumnClient.customers.update({
						customerId: caller.organizationId,
						billingControls: {
							autoTopups: [
								{
									featureId: entry.featureId,
									enabled: false,
									threshold: entry.threshold,
									quantity: entry.quantity,
								},
							],
						},
					});
					await invalidateOrganizationBilling(caller.organizationId);
					return ctx.json({ autoTopups: result.billingControls.autoTopups });
				}
				const { pack } = await currentPack(caller.organizationId);
				const threshold = oneOf(
					"thresholdUsd",
					"thresholdGbHours",
					body.thresholdUsd,
					body.thresholdGbHours,
				);
				const amount = oneOf(
					"amountUsd",
					"gbHours",
					body.amountUsd,
					body.gbHours,
				);
				const thresholdGbMinutes = autoTopupThresholdGbMinutes(pack, threshold);
				if (thresholdGbMinutes === null) {
					throw new APIError("BAD_REQUEST", {
						message: "Set a top-up threshold within the allowed range.",
					});
				}
				if (
					amount.units !== undefined &&
					(amount.units < GB_HOUR_PURCHASE.min ||
						amount.units > GB_HOUR_PURCHASE.max)
				) {
					throw new APIError("BAD_REQUEST", {
						message: "Choose an amount within the purchase range.",
					});
				}
				const purchase = requirePurchase(
					amount.usd !== undefined
						? gbHourPurchaseForUsd(pack, amount.usd)
						: gbHourPurchase(pack, amount.units),
				);
				const result = await autumnClient.customers.update({
					customerId: caller.organizationId,
					billingControls: {
						autoTopups: [
							{
								featureId: BOX_GB_MINUTES_FEATURE_ID,
								enabled: true,
								threshold: thresholdGbMinutes,
								quantity: purchase.gbMinutes,
							},
						],
					},
				});
				await invalidateOrganizationBilling(caller.organizationId);
				return ctx.json({ autoTopups: result.billingControls.autoTopups });
			},
		),
		autumnPreviewAttach: createAuthEndpoint(
			"/autumn/previewAttach",
			{
				method: "POST",
				body: z.object({ ...organizationBody, planId: z.string().min(1) }),
				use: [sessionMiddleware],
			},
			async (ctx) => {
				const caller = await billingCaller(ctx, "previewAttach");
				await refuseEnterprise(ctx.body.planId);
				const seats = Math.max(
					1,
					await countBillableSeats(caller.organizationId),
				);
				await refuseOversizedPlan(caller.organizationId, ctx.body.planId);
				const [{ quantities }, leavingPlanId, plans] = await Promise.all([
					seatPurchase(ctx.body.planId, seats),
					heldAutumnPlanId(caller.organizationId),
					catalogAutumnPlans(),
				]);
				const params = {
					customerId: caller.organizationId,
					planId: ctx.body.planId,
					...quantities,
					...carryOverCloudUsage(leavingPlanId, ctx.body.planId, plans),
				};
				const preview = await autumnClient.billing.previewAttach(params);
				const startsAt = await yearlyRenewalStart(
					caller.organizationId,
					ctx.body.planId,
					async () => preview,
				);
				return ctx.json(
					startsAt
						? await autumnClient.billing.previewAttach({ ...params, startsAt })
						: preview,
				);
			},
		),
		autumnUpdateSubscription: createAuthEndpoint(
			"/autumn/updateSubscription",
			{
				method: "POST",
				body: z.object({
					...organizationBody,
					planId: z.string().min(1),
					cancelAction: z.enum(["cancel_end_of_cycle", "uncancel"]),
				}),
				use: [sessionMiddleware],
			},
			async (ctx) => {
				const caller = await billingCaller(ctx, "updateSubscription");
				const planId = await subscribedPlanId(
					caller.organizationId,
					ctx.body.planId,
				);
				const result = await autumnClient.billing.update({
					customerId: caller.organizationId,
					planId,
					cancelAction: ctx.body.cancelAction,
				});
				await afterPlanChange(caller.organizationId);
				return ctx.json(result);
			},
		),
		autumnPreviewUpdateSubscription: createAuthEndpoint(
			"/autumn/previewUpdateSubscription",
			{
				method: "POST",
				body: z.object({
					...organizationBody,
					planId: z.string().min(1),
					cancelAction: z.enum(["cancel_end_of_cycle", "uncancel"]),
				}),
				use: [sessionMiddleware],
			},
			async (ctx) => {
				const caller = await billingCaller(ctx, "previewUpdateSubscription");
				const planId = await subscribedPlanId(
					caller.organizationId,
					ctx.body.planId,
				);
				return ctx.json(
					await autumnClient.billing.previewUpdate({
						customerId: caller.organizationId,
						planId,
						cancelAction: ctx.body.cancelAction,
					}),
				);
			},
		),
		autumnOpenCustomerPortal: createAuthEndpoint(
			"/autumn/openCustomerPortal",
			{
				method: "POST",
				body: z.object({ ...organizationBody, returnUrl: z.string().min(1) }),
				use: [sessionMiddleware, originCheck((ctx) => ctx.body.returnUrl)],
			},
			async (ctx) => {
				const caller = await billingCaller(ctx, "openCustomerPortal");
				await ensureAutumnCustomer(caller.organizationId);
				return ctx.json(
					await autumnClient.billing.openCustomerPortal({
						customerId: caller.organizationId,
						returnUrl: ctx.body.returnUrl,
					}),
				);
			},
		),
		autumnGetOrCreateCustomer: createAuthEndpoint(
			"/autumn/getOrCreateCustomer",
			{
				method: "POST",
				body: z.object(organizationBody).optional(),
				use: [sessionMiddleware],
			},
			async (ctx) => {
				const caller = await billingCaller(ctx, "getOrCreateCustomer");
				await ensureAutumnCustomer(caller.organizationId);
				return ctx.json(
					await autumnClient.customers.get({
						customerId: caller.organizationId,
						expand: [
							...(caller.role === "owner" ? OWNER_EXPAND : ADMIN_EXPAND),
						],
					}),
				);
			},
		),
		autumnListPlans: createAuthEndpoint(
			"/autumn/listPlans",
			{
				method: "POST",
				body: z.object(organizationBody).optional(),
				use: [sessionMiddleware],
			},
			async (ctx) => {
				await billingCaller(ctx, "listPlans");
				return ctx.json({ list: await catalogAutumnPlans() });
			},
		),
		autumnAggregateEvents: createAuthEndpoint(
			"/autumn/aggregateEvents",
			{
				method: "POST",
				body: z.object({
					...organizationBody,
					featureId: z.enum([
						BOX_GB_MINUTES_FEATURE_ID,
						ACTIVE_CPU_MINUTES_FEATURE_ID,
					]),
					range: z.enum(["24h", "7d", "30d", "90d", "1bc", "3bc"]).optional(),
				}),
				use: [sessionMiddleware],
			},
			async (ctx) => {
				const caller = await billingCaller(ctx, "aggregateEvents");
				return ctx.json(
					await autumnClient.events.aggregate({
						customerId: caller.organizationId,
						featureId: ctx.body.featureId,
						...(ctx.body.range ? { range: ctx.body.range } : {}),
					}),
				);
			},
		),
	},
} satisfies BetterAuthPlugin;
