import type { HeldLine } from "@superset/shared/cloud-usage-display";

/** Free amounts in greys, bought credits in a chart color, overage in the warning color. */
export const SEGMENT_COLORS: Record<HeldLine["kind"] | "over", string> = {
	included: "bg-foreground/60",
	freeCredits: "bg-foreground/35",
	bought: "bg-chart-2",
	over: "bg-warning",
};
