import {
	type PlanTier,
	planTierFromSubscription,
} from "@superset/shared/billing";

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
	return available === false && plan !== undefined ? "denied" : "checking";
}

export type CloudEntryState = ReturnType<typeof cloudEntryState>;

export function retriedCloudAccess(
	organizationId: string | null,
	environments: {
		isSuccess: boolean;
		error: { data?: { code: string } | null } | null;
	},
	billing: {
		isSuccess: boolean;
		data?: {
			organizationId: string | null;
			plan: string | null;
			status: string | null;
		};
	},
): CloudEntryState {
	if (environments.isSuccess) return "available";
	if (
		environments.error?.data?.code !== "FORBIDDEN" ||
		!organizationId ||
		!billing.isSuccess ||
		!billing.data ||
		billing.data.organizationId !== organizationId
	)
		return "error";
	return cloudEntryState({
		plan: planTierFromSubscription(billing.data),
		available: false,
		failed: false,
	});
}

export function cloudSendState(
	access: CloudEntryState,
	waitingForSetup: boolean,
) {
	return access === "available" && waitingForSetup ? "checking" : access;
}

export function shouldWaitForCloud(access: CloudEntryState) {
	return access === "checking" || access === "error";
}

export function selectCloud(
	access: CloudEntryState,
	{
		fromLink = false,
		onRetry,
		onDenied,
		onUpgrade,
	}: {
		fromLink?: boolean;
		onRetry?: () => void;
		onDenied: () => void;
		onUpgrade: () => void;
	},
) {
	if (access === "locked") onUpgrade();
	if (access === "denied") onDenied();
	if (access === "error") onRetry?.();
	return access === "available" || (fromLink && access === "locked");
}
