import { planIncludesCloudWorkspaces } from "@superset/shared/billing";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";

/** Whether this window's organization has cloud workspaces; undefined until its plan loads. */
export function useCloudWorkspacesEnabled(): boolean | undefined {
	const { activePlan } = useCurrentPlan();
	return activePlan
		? planIncludesCloudWorkspaces(activePlan.planTier)
		: undefined;
}
