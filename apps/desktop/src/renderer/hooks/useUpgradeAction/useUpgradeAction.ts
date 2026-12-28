import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { usePlanCatalog } from "renderer/hooks/usePlanCatalog";
import { useOrganizationRole } from "renderer/routes/_authenticated/hooks/useOrganizationRole";
import { type UpgradeAction, upgradeActionFor } from "./utils/upgradeActionFor";

/** Null until the plan and the person's role are known. */
export function useUpgradeAction(): UpgradeAction | null {
	const { plan, activePlan } = useCurrentPlan();
	const { data: catalog } = usePlanCatalog();
	const role = useOrganizationRole();
	if (!activePlan || !role) return null;
	return upgradeActionFor({
		tier: activePlan.planTier ?? plan,
		catalog,
		isOwner: role === "owner",
		isPlanEnding: Boolean(activePlan.cancelAt || activePlan.scheduledPlanId),
	});
}
