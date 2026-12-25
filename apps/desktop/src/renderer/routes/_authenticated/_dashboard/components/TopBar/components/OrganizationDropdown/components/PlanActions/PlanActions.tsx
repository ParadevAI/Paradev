import { Trans } from "@lingui/react/macro";
import { DropdownMenuItem } from "@superset/ui/dropdown-menu";
import { FiUsers } from "react-icons/fi";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { usePlanCatalog } from "renderer/hooks/usePlanCatalog";
import { useInviteMember } from "renderer/routes/_authenticated/hooks/useInviteMember";
import { useSeatCap } from "renderer/routes/_authenticated/hooks/useSeatCap";
import { PlanMenuItem } from "./components/PlanMenuItem";
import { UpgradeMenuItem } from "./components/UpgradeMenuItem";

export function PlanActions({ planLabel }: { planLabel: string | null }) {
	const { plan, activePlan } = useCurrentPlan();
	const { data: catalog } = usePlanCatalog();
	const invite = useInviteMember();
	const { limit, atLimit, loaded } = useSeatCap({
		enabled: Boolean(invite) && plan !== "free",
	});

	return (
		<>
			<PlanMenuItem planLabel={planLabel} />
			<UpgradeMenuItem
				tier={activePlan ? (activePlan.planTier ?? plan) : null}
				provider={activePlan?.billingProvider}
				catalog={catalog}
			/>
			{invite && (
				<DropdownMenuItem
					onSelect={invite}
					disabled={
						!activePlan ||
						(plan !== "free" && limit !== null && (!loaded || atLimit))
					}
				>
					<FiUsers />
					<Trans>Invite teammate</Trans>
				</DropdownMenuItem>
			)}
		</>
	);
}
