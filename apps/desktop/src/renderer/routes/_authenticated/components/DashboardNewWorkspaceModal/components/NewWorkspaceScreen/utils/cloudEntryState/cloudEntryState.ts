import type { PlanTier } from "@superset/shared/billing";

export function cloudEntryState({
	plan,
	available,
	failed,
}: {
	plan: PlanTier | undefined;
	available: boolean | undefined;
	failed: boolean;
}) {
	if (available) return "available";
	if (failed) return "error";
	if (plan === "free" && available === false) return "locked";
	return available === false && plan !== undefined ? "error" : "checking";
}
