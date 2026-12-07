import {
	ALLOWANCE_UNAVAILABLE_FIELDS,
	type ALLOWANCE_UNAVAILABLE_REASONS,
	AUTO_TOPUP_DEFAULT,
	AUTO_TOPUP_THRESHOLD,
	type AutumnCatalogPlan,
	autoTopupThresholdForUsd,
	BOX_GB_MINUTES_FEATURE_ID,
	GB_HOUR_PURCHASE,
	GB_HOUR_PURCHASE_PRESETS,
	type GbHourRates,
	gbHourPurchase,
	gbHourPurchaseForUsd,
	gbHourRatesOf,
	gbMinutesUsd,
	isBoughtGbMinuteRow,
	isRecurringGbMinuteRow,
} from "@superset/shared/billing";
import type { CreditQuote } from "@superset/shared/cloud-usage-api";
import type { getAutumnCustomer } from "./customer";

export interface CloudAutoTopup {
	enabled: boolean;
	thresholdGbMinutes: number;
	quantityGbMinutes: number;
}

/** Autumn's cap on overage: `usage_percentage` is a percent of the plan's allowance. */
type CloudOverageLimit =
	| { type: "none" }
	| { type: "absolute"; gbMinutes: number }
	| { type: "usage_percentage"; percent: number };

/** One-off credit, in GB-minutes. */
interface CloudCredit {
	grantedGbMinutes: number;
	remainingGbMinutes: number;
}

interface CloudBoughtCredit extends CloudCredit {
	/** What the bought credit left cost, each row at its own price; null when a row has no price. Missing on a value cached before it. Not comparable with the auto top-up threshold, which Autumn checks against the whole balance. */
	remainingUsd?: number | null;
}

/** `null` in `bought` means a cached value from before it and the fields after it. */
export interface CloudUsage extends GbHourRates {
	includedGbMinutes: number | null;
	usedGbMinutes: number;
	overageGbMinutes: number;
	prepaidGbMinutes: number;
	/** Autumn's whole remaining balance of the feature: plan allowance, free credits and bought credits. Negative in overage. Null when unlimited; missing on a value cached before it. */
	remainingGbMinutes?: number | null;
	/** One-off rows sold at a prepaid price, with credit carried from an earlier pack. */
	bought: CloudBoughtCredit | null;
	/** One-off rows with no prepaid price: a grant. */
	freeCredits: CloudCredit | null;
	seats: number | null;
	overageLimit: CloudOverageLimit | null;
	/** Null when Autumn decides it on a rule this does not read: a percentage cap, a usage limit. */
	limitReached: boolean | null;
	autoTopup: CloudAutoTopup | null;
	resetsAt: string | null;
}

type Customer = Awaited<ReturnType<typeof getAutumnCustomer>>;

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

export function cloudUsageFromBalances(
	balances: Customer["balances"],
	billingControls?: Customer["billingControls"],
	plan: AutumnCatalogPlan | null = null,
	seats: number | null = null,
): CloudUsage | null {
	const balance = balances[BOX_GB_MINUTES_FEATURE_ID];
	if (!balance) return null;
	const breakdown = balance.breakdown ?? [];
	const recurring = breakdown.filter(isRecurringGbMinuteRow);
	const prepaid = breakdown.filter((item) => !isRecurringGbMinuteRow(item));
	const bought = prepaid.filter(isBoughtGbMinuteRow);
	const credit = (rows: typeof prepaid): CloudCredit => ({
		grantedGbMinutes: sum(
			rows.map((item) => item.includedGrant + item.prepaidGrant),
		),
		remainingGbMinutes: sum(rows.map((item) => item.remaining)),
	});
	const topup = billingControls?.autoTopups?.find(
		(item) => item.featureId === BOX_GB_MINUTES_FEATURE_ID,
	);
	const overageAllowed =
		billingControls?.overageAllowed?.find(
			(item) => item.featureId === BOX_GB_MINUTES_FEATURE_ID,
		)?.enabled ?? balance.overageAllowed;
	const spendLimit = billingControls?.spendLimits?.find(
		(item) => item.featureId === BOX_GB_MINUTES_FEATURE_ID && item.enabled,
	);
	const hasUsageLimit = billingControls?.usageLimits?.some(
		(item) => item.featureId === BOX_GB_MINUTES_FEATURE_ID && item.enabled,
	);
	const overageLimit: CloudOverageLimit = balance.unlimited
		? { type: "none" }
		: !overageAllowed
			? { type: "absolute", gbMinutes: 0 }
			: spendLimit?.overageLimit === undefined
				? { type: "none" }
				: spendLimit.limitType === "usage_percentage"
					? { type: "usage_percentage", percent: spendLimit.overageLimit }
					: { type: "absolute", gbMinutes: spendLimit.overageLimit };
	return {
		includedGbMinutes: balance.unlimited
			? null
			: breakdown.length
				? sum(recurring.map((item) => item.includedGrant))
				: balance.granted,
		usedGbMinutes: breakdown.length
			? sum(recurring.map((item) => item.usage))
			: balance.usage,
		overageGbMinutes: balance.unlimited
			? 0
			: breakdown.length
				? sum(
						recurring
							.filter((item) => item.price?.billingMethod === "usage_based")
							.map((item) => Math.max(0, item.usage - item.includedGrant)),
					)
				: Math.max(0, balance.usage - balance.granted),
		prepaidGbMinutes: Math.max(0, sum(prepaid.map((item) => item.remaining))),
		remainingGbMinutes: balance.unlimited ? null : balance.remaining,
		bought: {
			...credit(bought),
			remainingUsd: bought.reduce<number | null>(
				(total, item) =>
					total === null || item.price?.amount == null
						? null
						: total +
							(Math.max(0, item.remaining) * item.price.amount) /
								item.price.billingUnits,
				0,
			),
		},
		freeCredits: credit(prepaid.filter((item) => !isBoughtGbMinuteRow(item))),
		seats,
		overageLimit,
		limitReached:
			hasUsageLimit || overageLimit.type === "usage_percentage"
				? null
				: overageLimit.type === "absolute" &&
					balance.remaining <= -overageLimit.gbMinutes,
		autoTopup: topup
			? {
					enabled: topup.enabled,
					thresholdGbMinutes: topup.threshold,
					quantityGbMinutes: topup.quantity,
				}
			: null,
		...gbHourRatesOf(balance, plan),
		resetsAt: balance.nextResetAt
			? new Date(balance.nextResetAt).toISOString()
			: null,
	};
}

/** A field of the period's allowance this value cannot give, and why. */
export interface AllowanceUnavailable {
	field: (typeof ALLOWANCE_UNAVAILABLE_FIELDS)[number];
	reason: (typeof ALLOWANCE_UNAVAILABLE_REASONS)[number];
}

function creditLine(credit: CloudUsage["bought"], rate: number | null) {
	if (!credit?.grantedGbMinutes) return null;
	const used = credit.grantedGbMinutes - credit.remainingGbMinutes;
	return {
		usedGbHours: used / 60,
		totalGbHours: credit.grantedGbMinutes / 60,
		usedUsd: gbMinutesUsd(used, rate),
		totalUsd: gbMinutesUsd(credit.grantedGbMinutes, rate),
	};
}

/** `periodUsage`: an unlimited plan's usage in the period, as its one-off balance counts all time. */
export function allowanceOf(
	cloudUsage: CloudUsage,
	resetsAt: Date,
	rate: number | null,
	periodUsage?: { gbHours: number; usageUsd: number | null },
) {
	const included = cloudUsage.includedGbMinutes;
	const limit = cloudUsage.overageLimit;
	const unavailable: AllowanceUnavailable[] =
		cloudUsage.bought === null
			? ALLOWANCE_UNAVAILABLE_FIELDS.map((field) => ({
					field,
					reason: "not_read",
				}))
			: [];
	if (limit?.type === "usage_percentage") {
		unavailable.push({
			field: "extraUsageLimit",
			reason: "percent_of_allowance",
		});
	}
	if (cloudUsage.bought !== null && cloudUsage.limitReached === null) {
		unavailable.push({ field: "limitReached", reason: "not_tracked" });
	}
	return {
		allowance: {
			includedGbHours: included === null ? null : included / 60,
			usedGbHours: periodUsage?.gbHours ?? cloudUsage.usedGbMinutes / 60,
			overageGbHours: cloudUsage.overageGbMinutes / 60,
			prepaidRemainingGbHours: cloudUsage.prepaidGbMinutes / 60,
			resetsAt,
			usedUsd: periodUsage
				? periodUsage.usageUsd
				: gbMinutesUsd(cloudUsage.usedGbMinutes, rate),
			includedUsd: included === null ? null : gbMinutesUsd(included, rate),
			overageUsd: gbMinutesUsd(cloudUsage.overageGbMinutes, rate),
			seats: cloudUsage.seats,
			bought: creditLine(cloudUsage.bought, rate),
			freeCredits: creditLine(cloudUsage.freeCredits, rate),
			extraUsageLimit:
				limit?.type === "absolute"
					? {
							gbHours: limit.gbMinutes / 60,
							usd: gbMinutesUsd(limit.gbMinutes, rate),
						}
					: null,
			limitReached: cloudUsage.limitReached,
		},
		unavailable,
	};
}

/** `billing.cloudUsage`'s `creditsUsd`: the purchase options and auto top-up in dollars, at the plan's pack price. Null when the plan sells no credits. */
export type CreditsUsd = {
	/** The whole remaining balance (plan allowance, free credits and bought credits) at the pack price. Negative in overage: usage past the balance, owed on the next invoice. Auto top-up fires when this falls below `autoTopup.thresholdUsd`. Null when unlimited or not read. */
	allowanceAndCreditsRemainingUsd: number | null;
	/** What each preset amount in the Buy credits dialog charges. */
	purchasePresetsUsd: number[];
	/** What the smallest purchase charges. */
	purchaseMinUsd: number;
	/** What the largest purchase charges. */
	purchaseMaxUsd: number;
	/** The smallest and largest auto top-up threshold. */
	autoTopupThresholdMinUsd: number;
	autoTopupThresholdMaxUsd: number;
	/** What the Auto top-up dialog offers before one is saved. */
	autoTopupDefaultUsd: { thresholdUsd: number; amountUsd: number };
	/** Null when auto top-up was never set. */
	autoTopup: {
		enabled: boolean;
		/** The threshold in dollars at the pack price, compared with `allowanceAndCreditsRemainingUsd`. */
		thresholdUsd: number;
		/** What each top-up charges. */
		amountUsd: number;
	} | null;
} | null;

export function creditsUsdOf(cloudUsage: CloudUsage): CreditsUsd {
	const pack = cloudUsage.pack ?? null;
	if (!pack) return null;
	const topup = cloudUsage.autoTopup;
	const remaining = cloudUsage.remainingGbMinutes ?? null;
	const gbHoursUsd = (gbHours: number) =>
		((gbHours * 60) / pack.gbMinutes) * pack.price;
	return {
		allowanceAndCreditsRemainingUsd:
			remaining === null ? null : (remaining / pack.gbMinutes) * pack.price,
		purchasePresetsUsd: GB_HOUR_PURCHASE_PRESETS.map(
			(gbHours) => gbHourPurchase(pack, gbHours).price,
		),
		purchaseMinUsd: gbHourPurchase(pack, GB_HOUR_PURCHASE.min).price,
		purchaseMaxUsd: gbHourPurchase(pack, GB_HOUR_PURCHASE.max).price,
		autoTopupThresholdMinUsd:
			Math.ceil((AUTO_TOPUP_THRESHOLD.min * 60) / pack.gbMinutes) * pack.price,
		autoTopupThresholdMaxUsd: gbHoursUsd(AUTO_TOPUP_THRESHOLD.max),
		autoTopupDefaultUsd: {
			thresholdUsd: gbHoursUsd(AUTO_TOPUP_DEFAULT.thresholdGbHours),
			amountUsd: gbHourPurchase(pack, AUTO_TOPUP_DEFAULT.gbHours).price,
		},
		autoTopup: topup
			? {
					enabled: topup.enabled,
					thresholdUsd:
						(topup.thresholdGbMinutes / pack.gbMinutes) * pack.price,
					amountUsd: (topup.quantityGbMinutes / pack.gbMinutes) * pack.price,
				}
			: null,
	};
}

export function creditQuoteOf(
	cloudUsage: CloudUsage,
	usd: number,
): CreditQuote {
	const pack = cloudUsage.pack ?? null;
	if (!pack) return null;
	return {
		purchaseUsd: gbHourPurchaseForUsd(pack, usd)?.price ?? null,
		thresholdUsd: autoTopupThresholdForUsd(pack, usd)?.price ?? null,
	};
}
