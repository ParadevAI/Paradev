import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import {
	formatCurrency,
	formatList,
	formatNumber,
} from "@superset/i18n/format";
import {
	ADVERTISED_MACHINE_SIZE,
	finiteSeatLimit,
	gbHourPackPricePerGbHour,
	machineSpec,
	maxYearlyDiscount,
	offersYearlyDiscount,
	PLAN_PRICE_CURRENCY,
	type PlanFamily,
	seatPricePerMonth,
} from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import {
	type FamilyComparisonValues,
	familyComparisonValues,
} from "@superset/shared/plan-comparison";

export interface FamilyPriceSet extends FamilyComparisonValues {
	family: string;
	name: string;
	monthly: string;
	yearly: string;
	yearlyTotal: string | null;
	hasYearlyDiscount: boolean;
	hours: string | null;
	membersFeature: string | null;
	previousName: string | null;
}

export interface PlanPriceValues {
	families: FamilyPriceSet[];
	byFamily: Record<string, FamilyPriceSet>;
	maxDiscount: string | null;
	fromPrice: string | null;
	planPrices: string;
	allowanceItems: string[];
	packPrice: string | null;
}

const YEARLY_PRICE_ITEM = msg({
	message: "{name}: {monthly} per user/month, or {yearly} billed yearly",
});
const MONTHLY_PRICE_ITEM = msg({
	message: "{name}: {monthly} per user/month",
});
const ALLOWANCE_ITEM = msg({
	message: "{name}: {hours} hours ({gbHours} GB-hours) per seat",
});
const MEMBERS_FEATURE_UP_TO = msg({
	message: "{count, plural, one {Up to # member} other {Up to # members}}",
});
const MEMBERS_FEATURE_UNLIMITED = msg({ message: "Unlimited members" });

export function planPriceValues(
	catalog: PlanFamily[],
	i18n: I18n,
): PlanPriceValues {
	const locale = i18n.locale;
	const currency = (value: number) =>
		formatCurrency(
			value,
			PLAN_PRICE_CURRENCY,
			{ minimumFractionDigits: 0, maximumFractionDigits: 2 },
			locale,
		);
	const number = (value: number, digits: number) =>
		formatNumber(value, { maximumFractionDigits: digits }, locale);
	const standardBox = machineSpec(ADVERTISED_MACHINE_SIZE);
	const firstPack = catalog.find((family) => family.pack)?.pack;
	const families = catalog.map((family, index): FamilyPriceSet => {
		const hasYearlyDiscount = offersYearlyDiscount(family);
		const gbHoursPerSeat = family.advertisedGbHoursPerSeat;
		const memberCap = finiteSeatLimit(family.maxSeats);
		const declared = family.maxSeats !== null;
		return {
			family: family.family,
			name: family.name,
			monthly: currency(seatPricePerMonth(family, false)),
			yearly: currency(seatPricePerMonth(family, true)),
			yearlyTotal:
				hasYearlyDiscount && family.yearly
					? currency(family.yearly.seatPrice)
					: null,
			hasYearlyDiscount,
			...familyComparisonValues(family, i18n),
			hours: gbHoursPerSeat
				? number(gbHoursPerSeat / standardBox.memoryGb, 0)
				: null,
			membersFeature: !declared
				? null
				: memberCap === null
					? i18n._(MEMBERS_FEATURE_UNLIMITED)
					: i18n._({ ...MEMBERS_FEATURE_UP_TO, values: { count: memberCap } }),
			previousName: catalog[index - 1]?.name ?? null,
		};
	});
	const discount = maxYearlyDiscount(catalog);
	const cheapest = Math.min(
		...catalog.map((family) => seatPricePerMonth(family, true)),
	);
	return {
		families,
		byFamily: Object.fromEntries(families.map((set) => [set.family, set])),
		maxDiscount:
			discount > 0
				? formatNumber(
						discount,
						{ style: "percent", maximumFractionDigits: 0 },
						locale,
					)
				: null,
		fromPrice: Number.isFinite(cheapest) ? currency(cheapest) : null,
		planPrices: formatList(
			families.map((set) =>
				i18n._({
					...(set.hasYearlyDiscount ? YEARLY_PRICE_ITEM : MONTHLY_PRICE_ITEM),
					values: { name: set.name, monthly: set.monthly, yearly: set.yearly },
				}),
			),
			{ type: "conjunction" },
			locale,
		),
		allowanceItems: families
			.filter((set) => set.gbHours)
			.map((set) =>
				i18n._({
					...ALLOWANCE_ITEM,
					values: { hours: set.hours, gbHours: set.gbHours, name: set.name },
				}),
			),
		packPrice: firstPack ? currency(gbHourPackPricePerGbHour(firstPack)) : null,
	};
}

export function featureValues(set: FamilyPriceSet | undefined) {
	const standardBox = machineSpec(ADVERTISED_MACHINE_SIZE);
	return {
		gbHours: set?.gbHours ?? "",
		hours: set?.hours ?? "",
		previousPlan: set?.previousName ?? "",
		members: set?.membersFeature ?? "",
		vcpus: standardBox.vcpus,
		memoryGb: standardBox.memoryGb,
	};
}

/** A feature that depends on cloud values shows only when the plan has them. */
export function featureShown(
	feature: { needs?: "gbHours" | "members" },
	set: FamilyPriceSet | undefined,
): boolean {
	return !feature.needs || Boolean(featureValues(set)[feature.needs]);
}

export function faqValues(values: PlanPriceValues) {
	const standardBox = machineSpec(ADVERTISED_MACHINE_SIZE);
	return {
		vcpus: standardBox.vcpus,
		memoryGb: standardBox.memoryGb,
		planPrices: values.planPrices,
		packPrice: values.packPrice,
		trustHost: new URL(COMPANY.TRUST_URL).host,
	};
}

export function faqShown(
	item: { needs?: "prices" | "gbHours" | "pack" },
	values: PlanPriceValues,
): boolean {
	if (!item.needs) return true;
	const needed = {
		prices: values.planPrices,
		gbHours: values.allowanceItems.length > 0,
		pack: values.packPrice,
	}[item.needs];
	return Boolean(needed);
}
