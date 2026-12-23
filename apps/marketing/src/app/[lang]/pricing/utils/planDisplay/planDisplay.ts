import {
	type ComparisonRow,
	type ComparisonValue,
	comparisonValue as planComparisonValue,
} from "@superset/shared/plan-comparison";
import type { PricingTier } from "../../constants";
import type { FamilyPriceSet, PlanPriceValues } from "../planPriceValues";

export function seatPrice(
	set: FamilyPriceSet,
	yearly: boolean,
): { display: string; strikethrough: string | null } {
	return yearly && set.hasYearlyDiscount
		? { display: set.yearly, strikethrough: set.monthly }
		: { display: set.monthly, strikethrough: null };
}

export function comparisonValue(
	row: ComparisonRow,
	tier: PricingTier,
	values: PlanPriceValues,
): ComparisonValue | null {
	const column =
		tier.price.kind === "fixed"
			? "free"
			: tier.price.kind === "custom"
				? "enterprise"
				: "paid";
	return planComparisonValue(row, column, values.byFamily[tier.id]);
}
