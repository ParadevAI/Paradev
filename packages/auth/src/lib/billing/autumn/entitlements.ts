import {
	type MachineSize,
	type PlanTier,
	workspaceDriveGb,
} from "@superset/shared/billing";
import {
	CLOUD_ACCESS_FEATURE_ID,
	ENTERPRISE_ACCESS_FEATURE_ID,
	MACHINE_SIZE_FEATURE_IDS,
	PRO_ACCESS_FEATURE_ID,
} from "./features";

type Flags = Record<string, { planId: string | null } | undefined> | undefined;

export function tierFromFlags(flags: Flags): PlanTier {
	if (flags?.[ENTERPRISE_ACCESS_FEATURE_ID]) return "enterprise";
	if (flags?.[PRO_ACCESS_FEATURE_ID]) return "pro";
	return "free";
}

export function paidPlanIdFromFlags(flags: Flags): string | null {
	return (
		flags?.[ENTERPRISE_ACCESS_FEATURE_ID]?.planId ??
		flags?.[PRO_ACCESS_FEATURE_ID]?.planId ??
		null
	);
}

export function cloudAccessFromFlags(flags: Flags): boolean {
	return Boolean(flags?.[CLOUD_ACCESS_FEATURE_ID]);
}

export function gatedMachineSizesFromFlags(flags: Flags): MachineSize[] {
	return (
		Object.entries(MACHINE_SIZE_FEATURE_IDS) as [MachineSize, string][]
	).flatMap(([size, featureId]) => (flags?.[featureId] ? [size] : []));
}

export function workspaceDriveGbFromFlags(flags: Flags): number | null {
	return workspaceDriveGb((featureId) => Boolean(flags?.[featureId]));
}
