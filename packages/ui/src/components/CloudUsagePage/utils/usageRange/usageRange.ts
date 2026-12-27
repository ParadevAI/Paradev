import type { CloudRange } from "../../types";
import { addDays, billingDate, billingDayStart } from "../billingDay";

const DAYS = 30;

/**
 * A billing period or a custom range; with neither, the last 30 billing days, today included. The
 * window ends at the next Pacific midnight, so it stays the same all day.
 */
export function usageRange(
	period: { id: string } | CloudRange | undefined,
	now = new Date(),
) {
	if (period && "kind" in period) {
		return { from: period.start.toISOString(), to: period.end.toISOString() };
	}
	if (period) return { period: period.id };
	const today = billingDate(now);
	return {
		from: billingDayStart(addDays(today, 1 - DAYS)).toISOString(),
		to: billingDayStart(addDays(today, 1)).toISOString(),
	};
}
