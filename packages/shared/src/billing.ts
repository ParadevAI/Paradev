import { z } from "zod";

export const PLAN_TIERS = ["free", "pro", "enterprise"] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

/**
 * Subscription.status values considered "paying" for gating purposes.
 *
 * `past_due` counts. Stripe retries a failed payment for ~14 days before giving
 * up, and duplicating that window here would mean two sources of truth that
 * drift the moment anyone edits the retry schedule in the dashboard. When Stripe
 * does give up it cancels the subscription, `customer.subscription.deleted`
 * lands, and the row moves to `canceled` — dropping out of this list on its own.
 */
export const ACTIVE_SUBSCRIPTION_STATUSES = [
	"active",
	"trialing",
	"past_due",
] as const;
export type ActiveSubscriptionStatus =
	(typeof ACTIVE_SUBSCRIPTION_STATUSES)[number];

export function isPaidPlan(plan: string | null | undefined): boolean {
	return plan != null && plan !== "free";
}

export function isActiveSubscriptionStatus(
	status: string | null | undefined,
): status is ActiveSubscriptionStatus {
	return ACTIVE_SUBSCRIPTION_STATUSES.some((candidate) => candidate === status);
}

/**
 * Access continues, but collection is failing and the subscription will be
 * canceled if it keeps failing. Surface this — never gate on it.
 */
export function isPaymentFailingStatus(
	status: string | null | undefined,
): boolean {
	return status === "past_due";
}

/** The paying tiers, for SQL filters; `isPaidPlanTier` is the same set in TypeScript. */
export const PAID_PLAN_TIERS = ["pro", "enterprise"] as const;

export function isPaidPlanTier(
	plan: string | null | undefined,
): plan is "pro" | "enterprise" {
	return plan === "pro" || plan === "enterprise";
}

/**
 * The tier to render right now. The subscription row wins over the session
 * (which can lag a checkout), but an unresolved query must not read as free —
 * that would show a live Upgrade to an organization that may already pay —
 * so the session plan fills in until it arrives.
 */
export function resolveCurrentPlan({
	subscriptionPlan,
	sessionPlan,
	subscriptionsLoaded,
}: {
	subscriptionPlan?: string | null;
	sessionPlan?: string | null;
	subscriptionsLoaded: boolean;
}): PlanTier {
	if (isPaidPlanTier(subscriptionPlan)) return subscriptionPlan;
	if (subscriptionsLoaded) return "free";
	if (isPaidPlanTier(sessionPlan)) return sessionPlan;
	return "free";
}

export const PLAN_RANK: Record<PlanTier, number> = {
	free: 0,
	pro: 1,
	enterprise: 2,
};

/**
 * Environments an organization may hold when its plan carries no
 * `environments` feature in Autumn.
 * TODO(harshith): remove once every plan in Autumn sets `environments`; the
 * fallback exists only so the cap ships before the dashboard is configured.
 */
export const DEFAULT_ENVIRONMENT_LIMIT = 10;

/** The tier an org needs to create, run, or resume an automation. */
export const AUTOMATIONS_REQUIRED_PLAN: Exclude<PlanTier, "free"> = "pro";

/**
 * The plan tier a subscription row resolves to: its plan while the
 * subscription is still paying, `free` otherwise (or when there is no row).
 */
export function planTierFromSubscription(
	subscription:
		| { plan: string | null | undefined; status: string | null | undefined }
		| null
		| undefined,
): PlanTier {
	if (!subscription || !isActiveSubscriptionStatus(subscription.status)) {
		return "free";
	}
	const plan = subscription.plan;
	return plan === "pro" || plan === "enterprise" ? plan : "free";
}

/** Whether an org on this plan may create, run, or resume automations. */
export function planAllowsAutomations(plan: PlanTier): boolean {
	return PLAN_RANK[plan] >= PLAN_RANK[AUTOMATIONS_REQUIRED_PLAN];
}

/**
 * The billing tier each trigger kind needs. Automations are a Pro feature,
 * so every kind is at least Pro; a kind absent here would be free, which is
 * what the billing test guards against. One map for both sides of the
 * product: the desktop Add Trigger menu locks and badges off it, and the
 * dispatchers skip triggers above the org's plan. Editing a saved above-tier
 * trigger is deliberately still allowed — a downgraded org maintains its
 * automations, they just don't fire.
 */
const TRIGGER_KIND_REQUIRED_PLAN: Partial<
	Record<string, Exclude<PlanTier, "free">>
> = {
	schedule: AUTOMATIONS_REQUIRED_PLAN,
	github: "pro",
	slack: "pro",
	linear: "pro",
	sentry: "pro",
	notion: "pro",
	gmail: "pro",
	webhook: "pro",
	microsoft_teams: "enterprise",
};

/** The tier a trigger kind needs, or undefined when every plan has it. */
export function requiredPlanForTriggerKind(
	kind: string,
): Exclude<PlanTier, "free"> | undefined {
	return TRIGGER_KIND_REQUIRED_PLAN[kind];
}

/** Whether an org on this plan may run triggers of this kind. */
export function planAllowsTriggerKind(plan: PlanTier, kind: string): boolean {
	const required = TRIGGER_KIND_REQUIRED_PLAN[kind];
	return required === undefined || PLAN_RANK[plan] >= PLAN_RANK[required];
}

export const CLOUD_USAGE_REFUSAL_KEYS = [
	"serverError.cloudWorkspace.cloudNeedsPaidPlan",
	"serverError.cloudWorkspace.usageLimitReached",
] as const;

/** Clients read the key from `data`; the server's own `TRPCError` still holds it in `cause`. */
export function cloudUsageRefusalKey(
	error: unknown,
): (typeof CLOUD_USAGE_REFUSAL_KEYS)[number] | null {
	const { data, cause } =
		(error as {
			data?: { i18nKey?: unknown } | null;
			cause?: { i18nKey?: unknown } | null;
		} | null) ?? {};
	const i18nKey = data?.i18nKey ?? cause?.i18nKey;
	return CLOUD_USAGE_REFUSAL_KEYS.find((key) => key === i18nKey) ?? null;
}

export function isCloudUsageRefusal(error: unknown): boolean {
	return cloudUsageRefusalKey(error) !== null;
}

export const PLAN_PRICE_CURRENCY = "USD";

/** Autumn plan metadata keys that make a plan purchasable and place it in the lineup. */
export const PLAN_METADATA = {
	selfServe: "self_serve",
	family: "family",
	displayOrder: "display_order",
	maxSeats: "max_seats",
} as const;

export interface CatalogPrice {
	amount?: number | null;
	interval?: string | null;
	billingUnits?: number | null;
}

export interface AutumnProcessors {
	stripe?: { product_id?: string | null } | null;
}

export interface AutumnCatalogPlan {
	id: string;
	name: string;
	metadata?: Record<string, unknown> | null;
	stripeProductId?: string | null;
	price?: CatalogPrice | null;
	licenses?: Array<{ licensePlanId: string }> | null;
	items: Array<{
		featureId: string;
		included?: number | null;
		price?: CatalogPrice | null;
	}>;
}

export interface AutumnRestPlan {
	id: string;
	name: string;
	metadata?: Record<string, unknown> | null;
	processors?: AutumnProcessors | null;
	price?: { amount?: number | null; interval?: string | null } | null;
	licenses?: Array<{ license_plan_id: string }> | null;
	items: Array<{
		feature_id: string;
		included?: number | null;
		price?: {
			amount?: number | null;
			interval?: string | null;
			billing_units?: number | null;
		} | null;
	}>;
}

export function fromAutumnRest(plan: AutumnRestPlan): AutumnCatalogPlan {
	return {
		id: plan.id,
		name: plan.name,
		metadata: plan.metadata,
		stripeProductId: plan.processors?.stripe?.product_id ?? null,
		price: plan.price
			? { amount: plan.price.amount, interval: plan.price.interval }
			: null,
		licenses: plan.licenses?.map((license) => ({
			licensePlanId: license.license_plan_id,
		})),
		items: plan.items.map((item) => ({
			featureId: item.feature_id,
			included: item.included,
			price: item.price
				? {
						amount: item.price.amount,
						interval: item.price.interval,
						billingUnits: item.price.billing_units,
					}
				: null,
		})),
	};
}

export type PlanInterval = "month" | "year";

export interface CatalogPlan {
	id: string;
	name: string;
	interval: PlanInterval;
	seatPrice: number;
}

export interface PlanFamily {
	family: string;
	name: string;
	displayOrder: number;
	monthly: CatalogPlan | null;
	yearly: CatalogPlan | null;
	legacy: CatalogPlan[];
	gbMinutesPerSeat: number | null;
	/** The GB-hours per seat the family is sold with; null where it is not sold with cloud. */
	advertisedGbHoursPerSeat: number | null;
	overagePerGbHour: number | null;
	pack: GbHourPack | null;
	environments: number | null;
	maxSeats: number | null;
}

/** A one-off purchase of cloud GB-minutes that never expires. */
export interface GbHourPack {
	gbMinutes: number;
	price: number;
}

export function isSelfServeAutumnPlan(plan: AutumnCatalogPlan): boolean {
	return (
		plan.metadata?.[PLAN_METADATA.selfServe] === true &&
		typeof plan.metadata?.[PLAN_METADATA.family] === "string"
	);
}

/** The seat license plan a parent plan sells, when seats are licenses. */
export function seatLicensePlan(
	plan: AutumnCatalogPlan,
	plans: AutumnCatalogPlan[],
): AutumnCatalogPlan | null {
	const licensePlanId = plan.licenses?.[0]?.licensePlanId;
	return plans.find((candidate) => candidate.id === licensePlanId) ?? null;
}

/** Self-serve plans plus the license and legacy plans the lineup refers to. */
export function catalogPlansFrom(
	plans: AutumnCatalogPlan[],
	legacyPlanIds: readonly string[],
): AutumnCatalogPlan[] {
	const selfServe = plans.filter(isSelfServeAutumnPlan);
	const licenseIds = new Set(
		selfServe.flatMap(
			(plan) => plan.licenses?.map((license) => license.licensePlanId) ?? [],
		),
	);
	return plans.filter(
		(plan) =>
			isSelfServeAutumnPlan(plan) ||
			licenseIds.has(plan.id) ||
			legacyPlanIds.includes(plan.id),
	);
}

function positiveNumber(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? value
		: null;
}

/** The whole number of members `max_seats` declares, or null when it declares none. */
export function seatLimitFrom(
	metadata: Record<string, unknown> | null | undefined,
): number | null {
	const value = metadata?.[PLAN_METADATA.maxSeats];
	return typeof value === "number" && value >= 1 ? Math.floor(value) : null;
}

/** At or above this, `max_seats` means unlimited rather than a real cap. */
export const UNLIMITED_SEATS = 1_000_000;

/** The cap worth showing a person, or null when there is none to show. */
export function finiteSeatLimit(
	limit: number | null | undefined,
): number | null {
	return limit != null && limit < UNLIMITED_SEATS ? limit : null;
}

/**
 * The members a plan lets an organization hold, or null for no cap. The
 * customer's own `max_seats` only raises the plan's cap; it never adds one.
 */
export function memberCapOf(
	planMetadata: Record<string, unknown> | null | undefined,
	customerMetadata: Record<string, unknown> | null | undefined,
): number | null {
	const plan = finiteSeatLimit(seatLimitFrom(planMetadata));
	if (plan === null) return null;
	return finiteSeatLimit(Math.max(plan, seatLimitFrom(customerMetadata) ?? 0));
}

/** The seat price a plan bills, whether seats are licenses or a feature quantity. */
export function seatPriceOf(
	plan: AutumnCatalogPlan,
	plans: AutumnCatalogPlan[],
): CatalogPrice | null | undefined {
	const license = seatLicensePlan(plan, plans);
	return license
		? license.price
		: plan.items.find((item) => item.featureId === "seats")?.price;
}

export interface InvoiceLines {
	billing_reason: string | null;
	lines: {
		has_more: boolean;
		data: Array<{
			amount: number;
			description: string | null;
			quantity: number | null;
			period?: { start: number; end: number } | null;
			parent?: { type: string } | null;
			pricing?: { price_details?: { product: string } | null } | null;
		}>;
	};
}

export type InvoicePurchase =
	| { kind: "plan"; planName: string; seats: number }
	| { kind: "credits" };

export function seatProductPlanNames(
	plans: AutumnCatalogPlan[],
): Map<string, string> {
	const familyNames = new Map(
		planCatalogFromAutumn(plans).map((family) => [family.family, family.name]),
	);
	const names = new Map<string, string>();
	for (const plan of plans) {
		const family = plan.metadata?.[PLAN_METADATA.family];
		const name =
			typeof family === "string" ? familyNames.get(family) : undefined;
		const license = seatLicensePlan(plan, plans);
		const product = license
			? license.stripeProductId
			: seatPriceOf(plan, plans) && plan.stripeProductId;
		if (name && product && !names.has(product)) names.set(product, name);
	}
	return names;
}

const PLAN_PURCHASE_REASONS = new Set([
	"subscription_create",
	"subscription_cycle",
]);

/**
 * A mid-period seat change bills a proration, not the plan, so only a create or
 * a renewal is labelled. A renewal can still carry a pending proration's
 * negative Unused line.
 */
function planPurchase(
	invoice: InvoiceLines,
	seatPlanNames: Map<string, string>,
): InvoicePurchase | null {
	if (!PLAN_PURCHASE_REASONS.has(invoice.billing_reason ?? "")) return null;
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
	return { kind: "plan", planName, seats };
}

/**
 * Autumn bills a bought pack and an auto top-up alike: a one-off invoice item
 * for an instant, on the GB-minutes product, which also carries the metered
 * overage prices billed over a period on a subscription.
 */
function isCreditPurchase(
	invoice: InvoiceLines,
	creditProductId: string | null,
): boolean {
	return (
		creditProductId !== null &&
		invoice.billing_reason === "manual" &&
		!invoice.lines.has_more &&
		invoice.lines.data.length > 0 &&
		invoice.lines.data.every(
			(line) =>
				line.pricing?.price_details?.product === creditProductId &&
				line.parent?.type === "invoice_item_details" &&
				line.period != null &&
				line.period.start === line.period.end &&
				line.amount > 0,
		)
	);
}

function largestLineDescription(invoice: InvoiceLines): string | null {
	if (invoice.lines.has_more) return null;
	const [largest] = invoice.lines.data
		.filter((line) => line.amount !== 0)
		.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
	return largest?.description ?? null;
}

/**
 * `description` is Stripe's own text for an invoice that is neither a plan nor
 * a credit purchase, so it is shown untranslated, as on the Stripe invoice.
 */
export function describeInvoice(
	invoice: InvoiceLines,
	seatPlanNames: Map<string, string>,
	creditProductId: string | null,
): { purchase: InvoicePurchase | null; description: string | null } {
	const purchase = isCreditPurchase(invoice, creditProductId)
		? { kind: "credits" as const }
		: planPurchase(invoice, seatPlanNames);
	return {
		purchase,
		description: purchase ? null : largestLineDescription(invoice),
	};
}

function catalogPlan(
	plan: AutumnCatalogPlan,
	plans: AutumnCatalogPlan[],
): CatalogPlan | null {
	const price = seatPriceOf(plan, plans);
	const interval = price?.interval;
	if (price?.amount == null || (interval !== "month" && interval !== "year")) {
		return null;
	}
	return { id: plan.id, name: plan.name, interval, seatPrice: price.amount };
}

/** The Autumn features a cloud workspace boot is billed on; also the usage events' features. */
export const BOX_GB_MINUTES_FEATURE_ID = "box_gb_minutes";
export const ACTIVE_CPU_MINUTES_FEATURE_ID = "active_cpu_minutes";

function gbMinutesPerSeat(
	plan: AutumnCatalogPlan,
	plans: AutumnCatalogPlan[],
): number | null {
	return positiveNumber(
		seatLicensePlan(plan, plans)?.items.find(
			(item) => item.featureId === BOX_GB_MINUTES_FEATURE_ID,
		)?.included,
	);
}

function environmentLimit(plan: AutumnCatalogPlan): number | null {
	return positiveNumber(
		plan.items.find((item) => item.featureId === "environments")?.included,
	);
}

function perGbHour(
	price:
		| { amount?: number | null; billingUnits?: number | null }
		| null
		| undefined,
): number | null {
	if (price?.amount == null) return null;
	return gbHourPackPricePerGbHour({
		price: price.amount,
		gbMinutes: price.billingUnits ?? 1,
	});
}

function overagePerGbHour(plan: AutumnCatalogPlan): number | null {
	return perGbHour(
		plan.items.find(
			(item) =>
				item.featureId === BOX_GB_MINUTES_FEATURE_ID &&
				item.price?.interval === "month",
		)?.price,
	);
}

/** The plan's one-off GB-minute purchase, when it sells one. */
export function gbHourPack(plan: AutumnCatalogPlan): GbHourPack | null {
	const price = plan.items.find(
		(item) =>
			item.featureId === BOX_GB_MINUTES_FEATURE_ID &&
			item.price?.interval === "one_off",
	)?.price;
	const gbMinutes = positiveNumber(price?.billingUnits);
	const amount = positiveNumber(price?.amount);
	return gbMinutes && amount ? { gbMinutes, price: amount } : null;
}

/** The fields of an Autumn GB-minute balance row that price it. */
export interface GbMinuteBalanceRow {
	includedGrant: number;
	prepaidGrant: number;
	reset: { interval: string } | null;
	price: {
		amount?: number | null;
		billingUnits: number;
		billingMethod: string;
	} | null;
}

export interface GbHourRates {
	/** The price of a GB-hour past the allowance. */
	overagePerGbHour: number | null;
	/** What the credit bought so far cost per GB-hour; null with none bought or a tiered price. */
	boughtPerGbHour: number | null;
	/** What the next purchase costs: Autumn charges the one-off item of the plan the customer holds. */
	pack: GbHourPack | null;
}

export function isRecurringGbMinuteRow(row: GbMinuteBalanceRow): boolean {
	return row.reset?.interval !== "one_off";
}

export function isBoughtGbMinuteRow(row: GbMinuteBalanceRow): boolean {
	return !isRecurringGbMinuteRow(row) && row.price?.billingMethod === "prepaid";
}

function paidPerGbHour(rows: GbMinuteBalanceRow[]): number | null {
	let gbMinutes = 0;
	let usd = 0;
	for (const row of rows) {
		const granted = row.includedGrant + row.prepaidGrant;
		if (granted === 0) continue;
		if (row.price?.amount == null) return null;
		gbMinutes += granted;
		usd += (granted * row.price.amount) / row.price.billingUnits;
	}
	return gbMinutes > 0 ? (usd * 60) / gbMinutes : null;
}

/** The customer's own GB-hour prices: its balance rows first, then the plan version it holds, never the catalog. */
export function gbHourRatesOf(
	balance: { breakdown?: GbMinuteBalanceRow[] } | null | undefined,
	plan: AutumnCatalogPlan | null | undefined,
): GbHourRates {
	const rows = balance?.breakdown ?? [];
	const usageBased = rows.find(
		(row) =>
			isRecurringGbMinuteRow(row) && row.price?.billingMethod === "usage_based",
	);
	return {
		overagePerGbHour:
			perGbHour(usageBased?.price) ?? (plan ? overagePerGbHour(plan) : null),
		boughtPerGbHour: paidPerGbHour(rows.filter(isBoughtGbMinuteRow)),
		pack: plan ? gbHourPack(plan) : null,
	};
}

export const GB_HOUR_PURCHASE = { min: 100, max: 30_000 };

/** The limit's next step: buy more GB-hours when the organization's plan sells a pack, else upgrade. */
export function offersGbHourPack(
	plan: { pack: GbHourPack | null } | null | undefined,
): boolean {
	return Boolean(plan?.pack);
}

/** What buying about `gbHours` costs: whole pack units, never past the maximum. */
export function gbHourPurchase(pack: GbHourPack, gbHours: number): GbHourPack {
	const unitsFor = (hours: number) => (hours * 60) / pack.gbMinutes;
	const units = Math.min(
		Math.max(1, Math.floor(unitsFor(GB_HOUR_PURCHASE.max))),
		Math.max(1, Math.ceil(unitsFor(gbHours))),
	);
	return {
		gbMinutes: units * pack.gbMinutes,
		price: units * pack.price,
	};
}

/** The amounts the Buy credits dialog offers, in GB-hours. */
export const GB_HOUR_PURCHASE_PRESETS = [500, 1000, 2500, 5000];

/** Auto top-up threshold in GB-hours; 0 would never fire. */
export const AUTO_TOPUP_THRESHOLD = { min: 1, max: 100_000 };

/** What the Auto top-up dialog offers before one is saved, in GB-hours. */
export const AUTO_TOPUP_DEFAULT = { thresholdGbHours: 100, gbHours: 1000 };

/** Absorbs the float error of a division that should be whole. */
export const WHOLE_EPSILON = 1e-9;

/** The whole pack units a dollar amount buys, never more than the amount; null outside `GB_HOUR_PURCHASE`. */
export function gbHourPurchaseForUsd(
	pack: GbHourPack,
	usd: number,
): GbHourPack | null {
	const units = Math.floor(usd / pack.price + WHOLE_EPSILON);
	const gbMinutes = units * pack.gbMinutes;
	if (units < 1) return null;
	if (gbMinutes < GB_HOUR_PURCHASE.min * 60) return null;
	if (gbMinutes > GB_HOUR_PURCHASE.max * 60) return null;
	return { gbMinutes, price: units * pack.price };
}

/** The threshold a dollar amount sets: whole pack units, never more than the amount; null outside `AUTO_TOPUP_THRESHOLD`. */
export function autoTopupThresholdForUsd(
	pack: GbHourPack,
	usd: number,
): GbHourPack | null {
	const units = Math.floor(usd / pack.price + WHOLE_EPSILON);
	const gbMinutes = units * pack.gbMinutes;
	if (units < 1) return null;
	if (gbMinutes < AUTO_TOPUP_THRESHOLD.min * 60) return null;
	if (gbMinutes > AUTO_TOPUP_THRESHOLD.max * 60) return null;
	return { gbMinutes, price: units * pack.price };
}

/** The allowance fields a billing value can fail to give; the router's output lists them. */
export const ALLOWANCE_UNAVAILABLE_FIELDS = [
	"seats",
	"bought",
	"freeCredits",
	"extraUsageLimit",
	"limitReached",
] as const;

/** Why a billing value cannot give a field; the router's output lists them. */
export const ALLOWANCE_UNAVAILABLE_REASONS = [
	"not_read",
	"percent_of_allowance",
	"not_tracked",
] as const;

/** Exact: rounding is the formatter's, at display. */
export function gbMinutesUsd(
	gbMinutes: number,
	overagePerGbHour: number | null,
) {
	return overagePerGbHour === null ? null : (gbMinutes / 60) * overagePerGbHour;
}

export function gbHourPackPricePerGbHour(pack: GbHourPack): number {
	return (pack.price * 60) / pack.gbMinutes;
}

/** Pro seats still carry a GB-minute grant in Autumn, but only Team and up are sold with cloud. */
const FAMILIES_WITHOUT_ADVERTISED_CLOUD: readonly string[] = ["pro"];

/** The purchasable lineup, one entry per family, ordered for display. */
export function planCatalogFromAutumn(
	plans: AutumnCatalogPlan[],
): PlanFamily[] {
	const families = new Map<string, PlanFamily>();
	for (const plan of plans.filter(isSelfServeAutumnPlan)) {
		const priced = catalogPlan(plan, plans);
		if (!priced) continue;
		const key = plan.metadata?.[PLAN_METADATA.family] as string;
		const family = families.get(key) ?? {
			family: key,
			name: plan.name,
			displayOrder: Number.POSITIVE_INFINITY,
			monthly: null,
			yearly: null,
			legacy: [],
			gbMinutesPerSeat: null,
			advertisedGbHoursPerSeat: null,
			overagePerGbHour: null,
			pack: null,
			environments: null,
			maxSeats: null,
		};
		if (priced.interval === "month") {
			family.monthly = priced;
			family.name = plan.name;
		} else {
			family.yearly = priced;
		}
		family.displayOrder = Math.min(
			family.displayOrder,
			positiveNumber(plan.metadata?.[PLAN_METADATA.displayOrder]) ??
				Number.POSITIVE_INFINITY,
		);
		family.gbMinutesPerSeat ??= gbMinutesPerSeat(plan, plans);
		family.advertisedGbHoursPerSeat =
			family.gbMinutesPerSeat === null ||
			FAMILIES_WITHOUT_ADVERTISED_CLOUD.includes(key)
				? null
				: family.gbMinutesPerSeat / 60;
		family.overagePerGbHour ??= overagePerGbHour(plan);
		family.pack ??= gbHourPack(plan);
		family.environments ??= environmentLimit(plan);
		family.maxSeats ??= seatLimitFrom(plan.metadata);
		families.set(key, family);
	}
	for (const plan of plans) {
		if (isSelfServeAutumnPlan(plan)) continue;
		const family = families.get(
			plan.metadata?.[PLAN_METADATA.family] as string,
		);
		const priced = family && catalogPlan(plan, plans);
		if (priced) family.legacy.push(priced);
	}
	return [...families.values()].sort(
		(a, b) =>
			a.displayOrder - b.displayOrder || a.family.localeCompare(b.family),
	);
}

/** The GB-hour price every self-serve family charges; null when none sells GB-minutes or they disagree. */
export function lineupRatePerGbHour(lineup: PlanFamily[]): number | null {
	const rates = new Set(
		lineup.flatMap((family) =>
			family.overagePerGbHour === null ? [] : [family.overagePerGbHour],
		),
	);
	return rates.size === 1 ? ([...rates][0] ?? null) : null;
}

/** Yearly only counts as an option when it costs less than twelve months. */
export function offersYearlyDiscount(family: PlanFamily): boolean {
	return Boolean(
		family.monthly &&
			family.yearly &&
			family.yearly.seatPrice < family.monthly.seatPrice * 12,
	);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const LONGEST_MONTHLY_PERIOD_DAYS = 60;

/**
 * Whether a subscription bills yearly, or null with nothing to read it from.
 * Rows from before `billingInterval` only have their period length.
 */
export function subscriptionIsYearly(subscription: {
	billingInterval?: string | null;
	periodStart?: Date | string | null;
	periodEnd?: Date | string | null;
}): boolean | null {
	const interval = subscription.billingInterval;
	if (interval === "year" || interval === "yearly") return true;
	if (interval === "month" || interval === "monthly") return false;
	if (!subscription.periodStart || !subscription.periodEnd) return null;
	const days =
		(new Date(subscription.periodEnd).getTime() -
			new Date(subscription.periodStart).getTime()) /
		DAY_MS;
	return days > LONGEST_MONTHLY_PERIOD_DAYS;
}

export function planForInterval(
	family: PlanFamily,
	yearly: boolean,
): CatalogPlan | null {
	if (yearly && offersYearlyDiscount(family)) return family.yearly;
	return family.monthly ?? family.yearly;
}

/** The per-seat monthly price a family's card shows for the chosen interval. */
export function seatPricePerMonth(family: PlanFamily, yearly: boolean): number {
	const plan = planForInterval(family, yearly);
	if (!plan) return 0;
	return plan.interval === "year" ? plan.seatPrice / 12 : plan.seatPrice;
}

export function familyForPlan(
	catalog: PlanFamily[],
	autumnPlanId: string | null | undefined,
): { family: PlanFamily; interval: PlanInterval; plan: CatalogPlan } | null {
	for (const family of catalog) {
		const plan = [family.monthly, family.yearly, ...family.legacy].find(
			(candidate) => candidate?.id === autumnPlanId,
		);
		if (plan) return { family, interval: plan.interval, plan };
	}
	return null;
}

/** The next family up that sells GB-hour packs, at the interval the subscription bills, yearly with none. */
export function upgradeOffer(
	catalog: PlanFamily[],
	current: PlanFamily | null,
	subscription: Parameters<typeof subscriptionIsYearly>[0] | null | undefined,
): { family: PlanFamily; plan: CatalogPlan } | null {
	const family = catalog.find(
		(candidate) =>
			candidate.pack && candidate.displayOrder > (current?.displayOrder ?? -1),
	);
	const plan =
		family &&
		planForInterval(
			family,
			(subscription && subscriptionIsYearly(subscription)) ?? true,
		);
	return family && plan ? { family, plan } : null;
}

export function maxYearlyDiscount(catalog: PlanFamily[]): number {
	return Math.max(
		0,
		...catalog
			.filter(offersYearlyDiscount)
			.map((family) =>
				family.monthly && family.yearly
					? 1 - family.yearly.seatPrice / (family.monthly.seatPrice * 12)
					: 0,
			),
	);
}

export const MEMORY_GB_PER_VCPU = 2;
/** The size an environment's golden box is built at. */
export const GOLDEN_BOX_VCPUS = 8;

export const MACHINE_SIZE_VCPUS = {
	small: 2,
	medium: 4,
	large: 8,
	xlarge: 16,
	"2xlarge": 32,
} as const;
export type MachineSize = keyof typeof MACHINE_SIZE_VCPUS;
export const MACHINE_SIZES = Object.keys(MACHINE_SIZE_VCPUS) as [
	MachineSize,
	...MachineSize[],
];
export const machineSizeSchema = z.enum(MACHINE_SIZES);
/** Every organization can run these; the rest need an Autumn feature each. */
export const OPEN_MACHINE_SIZES: readonly MachineSize[] = [
	"small",
	"medium",
	"large",
];
export const DEFAULT_MACHINE_SIZE: MachineSize = "medium";
/** The size of a workspace with no stored size: it was made before sizes existed. */
export const LEGACY_MACHINE_SIZE: MachineSize = "large";

export function isMachineSize(value: unknown): value is MachineSize {
	return typeof value === "string" && Object.hasOwn(MACHINE_SIZE_VCPUS, value);
}

export function offeredMachineSizes(
	gated: readonly MachineSize[],
): MachineSize[] {
	return MACHINE_SIZES.filter(
		(size) => OPEN_MACHINE_SIZES.includes(size) || gated.includes(size),
	);
}

export function defaultMachineSize(
	offered: readonly MachineSize[],
): MachineSize {
	return offered.includes(DEFAULT_MACHINE_SIZE)
		? DEFAULT_MACHINE_SIZE
		: (offered[0] ?? DEFAULT_MACHINE_SIZE);
}

export function machineSpec(size: MachineSize): {
	vcpus: number;
	memoryGb: number;
} {
	const vcpus = MACHINE_SIZE_VCPUS[size];
	return { vcpus, memoryGb: vcpus * MEMORY_GB_PER_VCPU };
}
