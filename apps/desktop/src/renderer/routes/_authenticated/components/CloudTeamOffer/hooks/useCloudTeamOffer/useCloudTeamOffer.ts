import { familyForPlan } from "@superset/shared/billing";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { usePlanCatalog } from "renderer/hooks/usePlanCatalog";
import { track } from "renderer/lib/analytics";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useOrganizationRole } from "renderer/routes/_authenticated/hooks/useOrganizationRole";
import { create } from "zustand";
import { canCompareTeam, teamBenefit } from "../../utils/teamBenefit";

const useDismissedPeriods = create<Record<string, string | null>>(() => ({}));

export function useCloudTeamOffer({
	enabled = true,
	showPlanPill = true,
	usedEnvironments,
	onCompare,
}: {
	enabled?: boolean;
	showPlanPill?: boolean;
	usedEnvironments?: number;
	onCompare?: () => void;
} = {}) {
	const navigate = useNavigate();
	const { activePlan } = useCurrentPlan();
	const role = useOrganizationRole();
	const { data: catalog } = usePlanCatalog();
	const eligible = enabled && canCompareTeam(role, activePlan);
	const usage = cloudTrpc.billing.cloudUsage.useQuery(undefined, {
		enabled: eligible,
	});
	const current =
		eligible && activePlan && catalog
			? familyForPlan(catalog, activePlan.autumnPlanId)?.family
			: null;
	const team =
		current?.family === "pro"
			? catalog?.find(
					(family) =>
						family.family === "team" &&
						family.displayOrder > current.displayOrder,
				)
			: null;
	const organizationId = activePlan?.organizationId;
	const period = usage.data?.resetsAt ?? null;
	const dismissed = useDismissedPeriods(
		(periods) => !!organizationId && periods[organizationId] === period,
	);
	const benefit = team
		? teamBenefit({
				team,
				usedEnvironments,
				usage:
					dismissed && usedEnvironments === undefined ? undefined : usage.data,
			})
		: null;
	const source =
		usedEnvironments === undefined ? "new_workspace" : "environments";
	const visible =
		!!benefit && (showPlanPill || benefit.kind !== "new_workspace");
	useEffect(() => {
		if (visible) track("cloud_team_offer_shown", { source });
	}, [source, visible]);
	if (!visible) return null;
	return {
		benefit,
		onDismiss() {
			if (organizationId)
				useDismissedPeriods.setState({ [organizationId]: period });
		},
		onCompare() {
			track("cloud_team_offer_clicked", { source, benefit: benefit.kind });
			onCompare?.();
			void navigate({
				to: "/settings/billing/plans",
				search: { highlight: "team" },
			});
		},
	};
}
