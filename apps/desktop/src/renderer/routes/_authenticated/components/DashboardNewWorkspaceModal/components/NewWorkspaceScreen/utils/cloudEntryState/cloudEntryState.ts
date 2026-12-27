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

type CloudEntryState = ReturnType<typeof cloudEntryState>;

export function shouldWaitForCloud(access: CloudEntryState) {
	return access === "checking" || access === "error";
}

export function selectCloud(
	access: CloudEntryState,
	{
		fromLink = false,
		onRetry,
		onUpgrade,
	}: { fromLink?: boolean; onRetry: () => void; onUpgrade: () => void },
) {
	if (access === "locked") onUpgrade();
	if (access === "error") onRetry();
	return access === "available" || (fromLink && access === "locked");
}
