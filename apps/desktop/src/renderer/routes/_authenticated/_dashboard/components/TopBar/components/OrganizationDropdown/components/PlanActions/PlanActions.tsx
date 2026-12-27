import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { usePlanCatalog } from "renderer/hooks/usePlanCatalog";
import { PlanMenuItem } from "./components/PlanMenuItem";
import { UpgradeMenuItem } from "./components/UpgradeMenuItem";

export function PlanActions({ planLabel }: { planLabel: string | null }) {
	const { plan, activePlan } = useCurrentPlan();
	const { data: catalog } = usePlanCatalog();

	return (
		<>
			<PlanMenuItem key={planLabel} planLabel={planLabel} />
			<UpgradeMenuItem
				tier={activePlan ? (activePlan.planTier ?? plan) : null}
				provider={activePlan?.billingProvider}
				catalog={catalog}
			/>
		</>
	);
}
