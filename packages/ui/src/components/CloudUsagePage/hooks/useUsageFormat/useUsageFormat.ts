"use client";

import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";

export function useUsageFormat() {
	const { t } = useLingui();
	const { formatCurrency, formatNumber } = useFormat();
	/** Under a cent but not nothing reads as "<$0.01". */
	const withDigits = (digits: number) => (usd: number) =>
		usd > 0 && usd < 0.01
			? `<${formatCurrency(0.01, "USD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
			: formatCurrency(usd, "USD", {
					minimumFractionDigits: usd === 0 ? 0 : digits,
					maximumFractionDigits: usd === 0 ? 0 : digits,
				});
	/** As in the design: $0, cents under $100, whole dollars from there. */
	const dollars = (usd: number) => withDigits(Math.abs(usd) < 100 ? 2 : 0)(usd);
	/** One precision for figures shown together, as on one card: whole dollars once any reaches $100. */
	const dollarsFor = (figures: number[]) =>
		withDigits(figures.some((usd) => Math.abs(usd) >= 100) ? 0 : 2);
	/** Dollars, or GB-hours on an unlimited plan, which has no price. */
	const amount = ({ usd, gbHours }: { usd: number | null; gbHours: number }) =>
		usd === null
			? t({
					message: `${formatNumber(gbHours, { maximumFractionDigits: 0 })} GB-hours`,
				})
			: dollars(usd);
	return { dollars, dollarsFor, amount };
}
