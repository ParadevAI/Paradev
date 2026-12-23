import type { CloudRange } from "../../types";
import { addDays, billingDayStart } from "../billingDay";
import { parseRangeParam } from "../periodParam";

/** The chosen period or custom range, or the newest period when nothing is chosen or the choice is gone. */
export function selectedPeriod<TPeriod extends { id: string }>(
	periods: TPeriod[] | undefined,
	periodId: string | undefined,
): TPeriod | CloudRange | undefined {
	const range = parseRangeParam(periodId);
	if (periodId && range) {
		return {
			kind: "range",
			id: periodId,
			start: billingDayStart(range.from),
			end: billingDayStart(addDays(range.to, 1)),
		};
	}
	return periods?.find((period) => period.id === periodId) ?? periods?.[0];
}
